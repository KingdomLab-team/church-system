import { community } from "@/config/community";

/**
 * Showcase ("demo") mode, for a public demo install that people can click
 * around without signing up. Off unless the build sets VITE_DEMO_MODE=true or
 * the database is marked `demo.instance` (resolved as `ResolvedFeatures.demo`),
 * so a real church never sees any of it.
 *
 * The demo accounts below exist only in the demo's own database, and their
 * passwords are deliberately public: anyone may use them. That database
 * resets itself every night and has no email, text-message or payment keys,
 * so a visitor can try anything without consequences (docs/DEMO.md).
 */
export const DEMO_MODE = import.meta.env.VITE_DEMO_MODE === "true";

export const DEMO_ACCOUNTS = {
  admin: {
    email: "demo-admin@example.org",
    password: "explore-the-demo",
    label: "Explore as a church admin",
    name: "church admin",
    description: "The admin console: people, check-in, giving, groups, events, services.",
    landing: "/admin",
  },
  member: {
    email: "demo-member@example.org",
    password: "explore-the-demo",
    label: "Explore as a church member",
    name: "church member",
    description: "The member app: your family, check-in, groups, giving, sermons.",
    landing: "/app",
  },
} as const;

export type DemoRole = keyof typeof DEMO_ACCOUNTS;

/** Where the banner sends people who want the platform for their own church. */
export const DEMO_REPO_URL = community.docsUrl.replace(/#.*$/, "");

/**
 * What the giving pages say in demo mode. A demo has no Stripe keys (nothing
 * can be charged), so the usual "coming soon" notice would mislead someone
 * evaluating the platform.
 */
export const DEMO_GIVING_NOTICE = {
  title: "Online giving is switched off in this demo",
  body: "On your church's site, people give here by card or bank transfer, one-time or monthly, as soon as you connect a free Stripe account. Nothing in this demo can be charged.",
} as const;
