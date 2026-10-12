#!/usr/bin/env node
// Encrypted backup of a church instance: the Postgres database (pg_dump) and
// every Supabase Storage bucket (site-assets, people-photos, ...).
//
//   npm run backup                          # writes backups/<timestamp>/
//   npm run backup -- --out /mnt/backups    # elsewhere
//   npm run backup -- --no-storage          # database only
//   npm run backup -- --decrypt backups/<ts>/db.sql.gz.enc            # restore plaintext next to it
//   npm run backup -- --upload-storage backups/<ts>/storage           # push decrypted files back
//
// Environment (same values as the deploy, plus the database URL and a passphrase):
//   SUPABASE_DB_URL             postgres://... (Supabase → Project Settings → Database → Connection string)
//   SUPABASE_URL                https://<ref>.supabase.co
//   SUPABASE_SERVICE_ROLE_KEY   service role key
//   BACKUP_PASSPHRASE           long random passphrase; files are AES-256-GCM encrypted with it
//
// Needs `pg_dump` on PATH (postgresql-client). See docs/BACKUPS.md for
// scheduling and restore drills.
import { spawnSync } from "node:child_process";
import { createHash, createCipheriv, createDecipheriv, randomBytes, scryptSync } from "node:crypto";
import { existsSync, mkdirSync, readFileSync, readdirSync, statSync, writeFileSync } from "node:fs";
import { basename, dirname, join, relative, resolve } from "node:path";
import { gunzipSync, gzipSync } from "node:zlib";

const args = process.argv.slice(2);
const opt = (name) => {
  const i = args.indexOf(name);
  return i >= 0 ? args[i + 1] : null;
};
const has = (name) => args.includes(name);
const log = {
  ok: (m) => console.log(`\x1b[32m✓\x1b[0m ${m}`),
  info: (m) => console.log(`\x1b[36m›\x1b[0m ${m}`),
  fail: (m) => console.error(`\x1b[31m✗ ${m}\x1b[0m`),
};

const passphrase = process.env.BACKUP_PASSPHRASE;
if (!passphrase || passphrase.length < 16) {
  log.fail(
    "Set BACKUP_PASSPHRASE (at least 16 characters). Store it somewhere safe: without it the backup is unreadable.",
  );
  process.exit(1);
}

// --- encryption: magic | salt(16) | iv(12) | tag(16) | ciphertext -------------
//
// The GCM tag length is fixed at 16 bytes. It has to be stated explicitly on
// the way back in: Node accepts 4, 8, 12, 13, 14, 15 or 16-byte tags for
// aes-256-gcm, so a truncated file would otherwise hand `setAuthTag` a short
// tag and quietly authenticate against as few as 32 bits. Passing
// `authTagLength` makes the decipher reject anything that is not 16.
const MAGIC = Buffer.from("CMSBK1");
const TAG_BYTES = 16;
const HEADER_BYTES = 6 + 16 + 12 + TAG_BYTES; // magic | salt | iv | tag
function encrypt(plain) {
  const salt = randomBytes(16);
  const iv = randomBytes(12);
  const key = scryptSync(passphrase, salt, 32);
  const cipher = createCipheriv("aes-256-gcm", key, iv, { authTagLength: TAG_BYTES });
  const enc = Buffer.concat([cipher.update(plain), cipher.final()]);
  return Buffer.concat([MAGIC, salt, iv, cipher.getAuthTag(), enc]);
}
function decrypt(buf) {
  if (!buf.subarray(0, 6).equals(MAGIC)) throw new Error("not a backup file (bad header)");
  if (buf.length < HEADER_BYTES) throw new Error("backup file is truncated (header incomplete)");
  const salt = buf.subarray(6, 22);
  const iv = buf.subarray(22, 34);
  const tag = buf.subarray(34, HEADER_BYTES);
  if (tag.length !== TAG_BYTES) throw new Error("backup file is truncated (bad auth tag)");
  const key = scryptSync(passphrase, salt, 32);
  const decipher = createDecipheriv("aes-256-gcm", key, iv, { authTagLength: TAG_BYTES });
  decipher.setAuthTag(tag);
  return Buffer.concat([decipher.update(buf.subarray(HEADER_BYTES)), decipher.final()]);
}

// --- decrypt mode -----------------------------------------------------------
const decryptPath = opt("--decrypt");
if (decryptPath) {
  const src = resolve(decryptPath);
  let out = decrypt(readFileSync(src));
  let dest = src.replace(/\.enc$/, "");
  if (dest.endsWith(".gz")) {
    out = gunzipSync(out);
    dest = dest.replace(/\.gz$/, "");
  }
  const target = opt("--out") ? resolve(opt("--out")) : dest;
  writeFileSync(target, out);
  log.ok(`decrypted to ${target} (${out.length} bytes)`);
  process.exit(0);
}

// --- storage upload mode ------------------------------------------------------
async function makeClient() {
  const url = process.env.SUPABASE_URL || process.env.VITE_SUPABASE_URL;
  const key = process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!url || !key) {
    log.fail("Set SUPABASE_URL and SUPABASE_SERVICE_ROLE_KEY.");
    process.exit(1);
  }
  const { createClient } = await import("@supabase/supabase-js");
  return createClient(url, key, { auth: { persistSession: false } });
}

function walk(dir) {
  const out = [];
  for (const name of readdirSync(dir)) {
    const p = join(dir, name);
    if (statSync(p).isDirectory()) out.push(...walk(p));
    else out.push(p);
  }
  return out;
}

const uploadDir = opt("--upload-storage");
if (uploadDir) {
  const sb = await makeClient();
  const root = resolve(uploadDir);
  let n = 0;
  for (const file of walk(root)) {
    const rel = relative(root, file).split(/[\\/]/);
    const bucket = rel.shift();
    let path = rel.join("/");
    let body = readFileSync(file);
    if (path.endsWith(".enc")) {
      body = decrypt(body);
      path = path.replace(/\.enc$/, "");
    }
    await sb.storage.createBucket(bucket, { public: true }).catch(() => undefined);
    const { error } = await sb.storage.from(bucket).upload(path, body, { upsert: true });
    if (error) log.fail(`${bucket}/${path}: ${error.message}`);
    else n++;
  }
  log.ok(`uploaded ${n} file(s)`);
  process.exit(0);
}

// --- backup mode --------------------------------------------------------------
const dbUrl = process.env.SUPABASE_DB_URL;
if (!dbUrl) {
  log.fail(
    "Set SUPABASE_DB_URL (Supabase → Project Settings → Database → Connection string, URI).",
  );
  process.exit(1);
}
const stamp = new Date().toISOString().replace(/[:.]/g, "-").slice(0, 19);
const outDir = resolve(opt("--out") ?? "backups", stamp);
mkdirSync(outDir, { recursive: true });
const manifest = { created_at: new Date().toISOString(), files: [] };
const record = (name, plainBytes, cipher) => {
  manifest.files.push({
    name,
    plain_bytes: plainBytes,
    sha256: createHash("sha256").update(cipher).digest("hex"),
  });
};

// 1. Database
log.info("dumping database with pg_dump…");
const dump = spawnSync(
  "pg_dump",
  ["--no-owner", "--no-privileges", "--format=plain", "--dbname", dbUrl],
  {
    encoding: "buffer",
    maxBuffer: 1024 * 1024 * 1024,
  },
);
if (dump.status !== 0) {
  log.fail(`pg_dump failed (is postgresql-client installed?):\n${dump.stderr?.toString() ?? ""}`);
  process.exit(1);
}
const gz = gzipSync(dump.stdout);
const dbCipher = encrypt(gz);
writeFileSync(join(outDir, "db.sql.gz.enc"), dbCipher);
record("db.sql.gz.enc", dump.stdout.length, dbCipher);
log.ok(
  `database: ${(dump.stdout.length / 1e6).toFixed(1)} MB dumped, ${(dbCipher.length / 1e6).toFixed(1)} MB encrypted`,
);

// 2. Storage buckets
if (!has("--no-storage")) {
  const sb = await makeClient();
  const { data: buckets, error } = await sb.storage.listBuckets();
  if (error) log.fail(`could not list buckets: ${error.message}`);
  let files = 0;
  for (const b of buckets ?? []) {
    const queue = [""];
    while (queue.length) {
      const prefix = queue.shift();
      const { data: items } = await sb.storage.from(b.name).list(prefix, { limit: 1000 });
      for (const it of items ?? []) {
        const path = prefix ? `${prefix}/${it.name}` : it.name;
        if (!it.id) {
          queue.push(path); // folder
          continue;
        }
        const { data: blob, error: dlErr } = await sb.storage.from(b.name).download(path);
        if (dlErr || !blob) {
          log.fail(`${b.name}/${path}: ${dlErr?.message ?? "download failed"}`);
          continue;
        }
        const plain = Buffer.from(await blob.arrayBuffer());
        const cipher = encrypt(plain);
        const dest = join(outDir, "storage", b.name, `${path}.enc`);
        mkdirSync(dirname(dest), { recursive: true });
        writeFileSync(dest, cipher);
        record(`storage/${b.name}/${path}.enc`, plain.length, cipher);
        files++;
      }
    }
  }
  log.ok(`storage: ${files} file(s) from ${buckets?.length ?? 0} bucket(s)`);
}

writeFileSync(join(outDir, "manifest.json"), JSON.stringify(manifest, null, 2));
log.ok(
  `backup written to ${outDir} (${basename(outDir)}). Keep BACKUP_PASSPHRASE with it, separately.`,
);
if (!existsSync(join(outDir, ".gitignore"))) writeFileSync(join(outDir, ".gitignore"), "*\n");
