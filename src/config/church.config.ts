// AUTO-GENERATED — do not edit by hand.
// Source: churches/example.church.json
// Regenerate: node scripts/provision-church.mjs churches/example.church.json --write-config
import type { ChurchConfig } from "./church.config.types";

export type { ChurchConfig } from "./church.config.types";
export { buildThemeCss } from "./church.config.types";

export const churchConfig: ChurchConfig = {
  name: "Grace Community Church",
  shortName: "Grace Community",
  initials: "G",
  portalName: "Grace Portal",
  location: "Franklin, Tennessee",
  tagline: "A welcoming family of faith in Franklin, Tennessee. Come as you are.",
  domain: "gracecommunity.example.org",
  meta: {
    title: "Grace Community Church · Franklin, Tennessee",
    description:
      "Grace Community Church is a welcoming family of faith in Franklin, Tennessee. Join us Sunday at 10:30 AM.",
    ogTitle: "Grace Community Church · Franklin, Tennessee",
    ogDescription: "A welcoming family of faith in Franklin, Tennessee. Come as you are.",
    ogImage: "https://gracecommunity.example.org/og.png",
  },
  contact: {
    phone: "(615) 555-0100",
    email: "hello@gracecommunity.example.org",
    websiteUrl: "https://gracecommunity.example.org",
  },
  visitAddress: {
    lines: ["100 Main Street", "Franklin, TN 37064"],
  },
  serviceTimes: ["Sunday Worship · 10:30 AM", "Wednesday Bible Study · 6:30 PM"],
  social: {
    facebook: "https://www.facebook.com/example",
    instagram: "https://www.instagram.com/example",
  },
  theme: {
    roles: {
      primary: "#1e3a5f",
      secondary: "#eef1f5",
      accent: "#b8860b",
      background: "#fbfaf7",
      header: "#1e3a5f",
    },
    displayFont: '"Fraunces", Georgia, serif',
    bodyFont: '"Inter", system-ui, sans-serif',
    fontsHref:
      "https://fonts.googleapis.com/css2?family=Fraunces:wght@500;600;700&family=Inter:wght@400;500;600;700&display=swap",
  },
  features: {
    website: true,
    crm: true,
    giving: true,
    sms: false,
    email: true,
    checkin: true,
    facilities: false,
    sermons: true,
    sermonContent: false,
    retreats: false,
    missions: true,
  },
};
