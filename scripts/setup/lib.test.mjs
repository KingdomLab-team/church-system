import { describe, expect, it } from "vitest";
import {
  checkAnswers,
  findProject,
  formatRecordTable,
  generateHookSecret,
  generatePassword,
  hostInZone,
  isApex,
  mapIntegrationEnv,
  mergeEnv,
  nodeVersionOk,
  normalizeDomain,
  parseAnswerArgs,
  parseEnv,
  pickApiKeys,
  pickProductionAlias,
  projectRefFromUrl,
  quoteWinArg,
  regionForTimezone,
  resendRecords,
  siteUrlLines,
  slugify,
  vercelDnsAddArgs,
  vercelSiteRecords,
  zoneOf,
} from "./lib.mjs";

describe("env files", () => {
  it("parses KEY=value, skipping comments and stripping quotes", () => {
    expect(parseEnv('# c\nA=1\n\nB="two words"\nC=x=y\nbad line\n')).toEqual({
      A: "1",
      B: "two words",
      C: "x=y",
    });
  });

  it("rewrites existing keys in place and appends new ones", () => {
    const before = "# header\nA=\n# keep\nB=old\n";
    expect(mergeEnv(before, { B: "new", C: "3", D: undefined })).toBe(
      "# header\nA=\n# keep\nB=new\nC=3\n",
    );
  });
});

describe("secrets", () => {
  it("makes a hook secret in Supabase's v1,whsec_ base64 format", () => {
    const s = generateHookSecret();
    expect(s).toMatch(/^v1,whsec_[A-Za-z0-9+/]{43}=$/);
    expect(Buffer.from(s.slice("v1,whsec_".length), "base64")).toHaveLength(32);
  });

  it("makes URL-safe passwords", () => {
    const p = generatePassword(40);
    expect(p).toHaveLength(40);
    expect(p).toMatch(/^[A-Za-z0-9]+$/);
    expect(generatePassword()).not.toBe(generatePassword());
  });
});

describe("names and domains", () => {
  it("slugifies church names", () => {
    expect(slugify("St. Mary's Église, Tulsa")).toBe("st-mary-s-eglise-tulsa");
    expect(slugify("!!!")).toBe("church");
  });

  it("reads the project ref from a Supabase URL", () => {
    expect(projectRefFromUrl("https://abcdefghijklmnopqrst.supabase.co")).toBe(
      "abcdefghijklmnopqrst",
    );
    expect(projectRefFromUrl("https://example.com")).toBeNull();
  });

  it("normalizes what people type as a domain", () => {
    expect(normalizeDomain(" HTTPS://www.GraceChurch.org/about ")).toBe("gracechurch.org");
    expect(normalizeDomain("church.example.co.uk")).toBe("church.example.co.uk");
    expect(normalizeDomain("none")).toBeNull();
    expect(normalizeDomain("not a domain")).toBeNull();
  });

  it("finds the zone and registrar host for apex and subdomains", () => {
    expect(zoneOf("gracechurch.org")).toBe("gracechurch.org");
    expect(zoneOf("www2.grace.co.uk")).toBe("grace.co.uk");
    expect(isApex("gracechurch.org")).toBe(true);
    expect(isApex("church.example.org")).toBe(false);
    expect(hostInZone("send", "gracechurch.org")).toBe("send");
    expect(hostInZone("", "gracechurch.org")).toBe("@");
    expect(hostInZone("resend._domainkey", "church.example.org")).toBe("resend._domainkey.church");
    expect(hostInZone("@", "church.example.org")).toBe("church");
  });
});

describe("tooling", () => {
  it("compares Node versions against the engines floor", () => {
    expect(nodeVersionOk("v20.19.0")).toBe(true);
    expect(nodeVersionOk("v22.1.0")).toBe(true);
    expect(nodeVersionOk("v20.18.9")).toBe(false);
    expect(nodeVersionOk("v18.20.0")).toBe(false);
  });

  it("quotes Windows shell arguments only when needed", () => {
    expect(quoteWinArg("plain")).toBe("plain");
    expect(quoteWinArg("two words")).toBe('"two words"');
    expect(quoteWinArg('v=spf1 "x"')).toBe('"v=spf1 \\"x\\""');
    expect(quoteWinArg("")).toBe('""');
  });
});

describe("Supabase", () => {
  it("picks a nearby region from the time zone", () => {
    expect(regionForTimezone("America/Chicago")).toBe("us-east-1");
    expect(regionForTimezone("America/Los_Angeles")).toBe("us-west-1");
    expect(regionForTimezone("Europe/London")).toBe("eu-west-2");
    expect(regionForTimezone("Europe/Berlin")).toBe("eu-central-1");
    expect(regionForTimezone("Australia/Sydney")).toBe("ap-southeast-2");
  });

  it("prefers the new key pair and falls back to legacy keys", () => {
    expect(
      pickApiKeys([
        { name: "anon", api_key: "eyJhbGciOiJIUzI1NiJ9.anon" },
        { name: "service_role", api_key: "eyJhbGciOiJIUzI1NiJ9.service" },
        { name: "default", type: "publishable", api_key: "sb_publishable_abcdefghijkl" },
        { name: "default", type: "secret", api_key: "sb_secret_uvwxyzabcdefgh" },
      ]),
    ).toEqual({ publishable: "sb_publishable_abcdefghijkl", secret: "sb_secret_uvwxyzabcdefgh" });
    expect(
      pickApiKeys([
        { name: "anon", api_key: "eyJhbGciOiJIUzI1NiJ9.anon" },
        { name: "service_role", api_key: "eyJhbGciOiJIUzI1NiJ9.service" },
        { name: "default", type: "secret", api_key: "sb_secret_ab··········" },
      ]),
    ).toEqual({ publishable: "eyJhbGciOiJIUzI1NiJ9.anon", secret: "eyJhbGciOiJIUzI1NiJ9.service" });
  });

  it("finds a project by ref or by name", () => {
    const list = [
      { id: "aaaaaaaaaaaaaaaaaaaa", name: "grace", status: "COMING_UP", region: "us-east-1" },
      { ref: "bbbbbbbbbbbbbbbbbbbb", name: "other", status: "ACTIVE_HEALTHY" },
    ];
    expect(findProject(list, { name: "grace" })?.ref).toBe("aaaaaaaaaaaaaaaaaaaa");
    expect(findProject(list, { ref: "bbbbbbbbbbbbbbbbbbbb" })?.status).toBe("ACTIVE_HEALTHY");
    expect(findProject(list, { name: "missing" })).toBeNull();
  });

  it("maps the Vercel Supabase integration's variables onto this app's names", () => {
    expect(
      mapIntegrationEnv({
        NEXT_PUBLIC_SUPABASE_URL: "https://x.supabase.co",
        SUPABASE_ANON_KEY: "anon",
        SUPABASE_SERVICE_ROLE_KEY: "service",
        POSTGRES_URL_NON_POOLING: "postgres://u:p@h:5432/postgres",
        POSTGRES_PASSWORD: "p",
        SUPABASE_URL: "",
      }),
    ).toEqual({
      SUPABASE_URL: "https://x.supabase.co",
      VITE_SUPABASE_URL: "https://x.supabase.co",
      SUPABASE_PUBLISHABLE_KEY: "anon",
      VITE_SUPABASE_PUBLISHABLE_KEY: "anon",
      SUPABASE_SERVICE_ROLE_KEY: "service",
      SUPABASE_DB_URL: "postgres://u:p@h:5432/postgres",
      SUPABASE_DB_PASSWORD: "p",
    });
    expect(mapIntegrationEnv({})).toEqual({});
  });
});

describe("Vercel", () => {
  it("derives the auth lines from the site URL", () => {
    expect(siteUrlLines("https://grace.org/")).toEqual({
      PUBLIC_SITE_URL: "https://grace.org",
      VITE_PUBLIC_SITE_URL: "https://grace.org",
      SUPABASE_AUTH_HOOK_URL: "https://grace.org/api/email/auth/webhook",
      SUPABASE_AUTH_REDIRECT_URLS: "https://grace.org/**",
    });
  });

  // SETUP-02. The client bundle renders canonical links, og:url and sitemap
  // entries, and Vite only injects VITE_-prefixed variables into it. If these
  // two ever drift apart, a church ships the template's example domain in
  // every canonical link while the server knows its real address.
  it("gives the client bundle the same origin as the server", () => {
    const lines = siteUrlLines("https://grace.org");
    expect(lines.VITE_PUBLIC_SITE_URL).toBe(lines.PUBLIC_SITE_URL);
  });

  it("picks the stable production alias, not the one-off deployment", () => {
    const json = JSON.stringify({
      url: "grace-abc123-team.vercel.app",
      aliases: ["grace-team.vercel.app", "grace.vercel.app", "grace-git-main-team.vercel.app"],
    });
    expect(
      pickProductionAlias(json, {
        project: "grace",
        deploymentHost: "grace-abc123-team.vercel.app",
      }),
    ).toBe("grace.vercel.app");
    expect(
      pickProductionAlias(json, { project: "x", deploymentHost: "grace-abc123-team.vercel.app" }),
    ).toBe("grace.vercel.app");
    expect(pickProductionAlias("nothing here", {})).toBeNull();
  });
});

describe("DNS", () => {
  it("points an apex and www at Vercel, or a subdomain by CNAME", () => {
    expect(vercelSiteRecords("grace.org").map((r) => `${r.type} ${r.host}`)).toEqual([
      "A @",
      "CNAME www",
    ]);
    expect(vercelSiteRecords("church.example.org")).toEqual([
      { purpose: "website", host: "church", type: "CNAME", value: "cname.vercel-dns.com" },
    ]);
  });

  it("turns Resend's records into registrar rows and vercel dns args", () => {
    const rows = resendRecords("grace.org", [
      {
        record: "SPF",
        name: "send",
        type: "MX",
        value: "feedback-smtp.us-east-1.amazonses.com",
        priority: 10,
      },
      { record: "SPF", name: "send", type: "TXT", value: "v=spf1 include:amazonses.com ~all" },
      { record: "DKIM", name: "resend._domainkey", type: "TXT", value: "p=MIGf" },
    ]);
    expect(rows.map((r) => r.host)).toEqual(["send", "send", "resend._domainkey"]);
    expect(vercelDnsAddArgs("grace.org", rows[0])).toEqual([
      "dns",
      "add",
      "grace.org",
      "send",
      "MX",
      "feedback-smtp.us-east-1.amazonses.com",
      "10",
    ]);
    expect(vercelDnsAddArgs("grace.org", rows[1])).toHaveLength(6);
    const table = formatRecordTable(rows);
    expect(table.split("\n")).toHaveLength(5);
    expect(table).toContain("v=spf1 include:amazonses.com ~all");
  });
});

describe("answers", () => {
  it("reports missing and invalid answers", () => {
    const { missing, invalid } = checkAnswers({
      "church.name": "Grace",
      "church.timezone": "Mars/Olympus",
      domain: "nope",
    });
    expect(missing.map((f) => f.key)).toEqual(["owner.email"]);
    expect(invalid.map((i) => i.field.key)).toEqual(["church.timezone", "domain"]);
  });

  it("accepts a complete set", () => {
    expect(
      checkAnswers({
        "church.name": "Grace",
        "church.timezone": "America/Chicago",
        "owner.email": "pastor@grace.org",
        "dns.mode": "vercel",
      }),
    ).toEqual({ missing: [], invalid: [] });
  });

  it("parses key=value arguments", () => {
    expect(parseAnswerArgs(["church.name=Grace Church", "x=a=b"])).toEqual({
      "church.name": "Grace Church",
      x: "a=b",
    });
    expect(() => parseAnswerArgs(["oops"])).toThrow();
  });
});
