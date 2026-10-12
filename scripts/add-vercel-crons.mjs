#!/usr/bin/env node
// Copy the `crons` entry from vercel.json into the Build Output API config that
// the Nitro Vercel preset writes at .vercel/output/config.json.
//
// Why this exists: the scheduler has to schedule itself on a fresh deploy, with
// no human step — nobody is supporting these installs long term (see
// docs/OWNING_THIS_PLATFORM.md). Vercel reads crons from vercel.json on a Git
// deploy, but a PREBUILT deploy (`vercel deploy --prebuilt`, which is how this
// repo's Build Output API artifact can also be shipped) only reads
// .vercel/output/config.json. Writing both from ONE source means the daily
// cron exists either way and the schedule still lives in exactly one place.
//
// Runs as part of `npm run build`. It never fails the build: the vercel.json
// entry alone still covers the normal Git deploy path.
//
// IT DELIBERATELY DOES NOTHING INSIDE VERCEL'S OWN BUILD. On a Git deploy
// Vercel has already read the crons from vercel.json before the build starts;
// writing them into the build output as well declares the same schedule twice,
// through two mechanisms with different rules about what a cron path may point
// at. This is the only Vercel-specific thing this branch introduced, and Vercel
// has failed on every commit of it after the build completes — the moment the
// build output config is validated — while the previous PR, which had neither
// file, deployed cleanly. So on Vercel we leave the output alone and let
// vercel.json be the single source; the injection stays for `vercel deploy
// --prebuilt`, which never reads vercel.json and is the only path that needs it.

import { existsSync, readFileSync, writeFileSync } from "node:fs";

const VERCEL_JSON = "vercel.json";
const OUTPUT_CONFIG = ".vercel/output/config.json";

function main() {
  // Vercel sets VERCEL=1 in its build container.
  if (process.env.VERCEL) {
    return "running inside Vercel; vercel.json already declares the cron";
  }
  if (!existsSync(VERCEL_JSON)) return "no vercel.json; nothing to do";
  if (!existsSync(OUTPUT_CONFIG)) return "no Vercel build output; nothing to do";

  const crons = JSON.parse(readFileSync(VERCEL_JSON, "utf8")).crons;
  if (!Array.isArray(crons) || crons.length === 0) return "vercel.json declares no crons";

  const config = JSON.parse(readFileSync(OUTPUT_CONFIG, "utf8"));
  if (Array.isArray(config.crons) && config.crons.length > 0) {
    return "the build output already declares crons; left alone";
  }

  config.crons = crons;
  writeFileSync(OUTPUT_CONFIG, `${JSON.stringify(config, null, 2)}\n`);
  return `added ${crons.length} cron(s) to ${OUTPUT_CONFIG}: ${crons
    .map((c) => `${c.schedule} ${c.path}`)
    .join(", ")}`;
}

try {
  console.log(`[vercel-crons] ${main()}`);
} catch (e) {
  console.warn("[vercel-crons] could not update the build output:", e?.message ?? e);
}
