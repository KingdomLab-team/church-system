// Payload builders for the various QR code types.

export type QrType =
  | "url"
  | "redirect"
  | "sms"
  | "vcard"
  | "wifi"
  | "calendar"
  | "connect_card"
  | "give_now"
  | "guest_wifi";

export interface VCardPayload {
  firstName: string;
  lastName: string;
  org?: string;
  title?: string;
  phone?: string;
  email?: string;
  url?: string;
}

export interface WifiPayload {
  ssid: string;
  password: string;
  encryption: "WPA" | "WEP" | "nopass";
  hidden?: boolean;
}

export interface SmsPayload {
  phone: string;
  body?: string;
}

export interface CalendarPayload {
  title: string;
  starts: string; // ISO
  ends: string; // ISO
  location?: string;
  description?: string;
}

function escIcs(s: string) {
  return s.replace(/\\/g, "\\\\").replace(/;/g, "\\;").replace(/,/g, "\\,").replace(/\n/g, "\\n");
}

function fmtIcsDate(iso: string) {
  return new Date(iso)
    .toISOString()
    .replace(/[-:]/g, "")
    .replace(/\.\d{3}/, "");
}

export function buildPayload(type: QrType, data: Record<string, unknown>): string {
  switch (type) {
    case "url":
    case "redirect":
    case "connect_card":
    case "give_now":
      return String(data.target ?? data.url ?? "");
    case "sms": {
      const p = data as unknown as SmsPayload;
      return `SMSTO:${p.phone}:${p.body ?? ""}`;
    }
    case "vcard": {
      const p = data as unknown as VCardPayload;
      return [
        "BEGIN:VCARD",
        "VERSION:3.0",
        `N:${p.lastName};${p.firstName}`,
        `FN:${p.firstName} ${p.lastName}`,
        p.org ? `ORG:${p.org}` : "",
        p.title ? `TITLE:${p.title}` : "",
        p.phone ? `TEL;TYPE=CELL:${p.phone}` : "",
        p.email ? `EMAIL:${p.email}` : "",
        p.url ? `URL:${p.url}` : "",
        "END:VCARD",
      ]
        .filter(Boolean)
        .join("\n");
    }
    case "wifi":
    case "guest_wifi": {
      const p = data as unknown as WifiPayload;
      return `WIFI:T:${p.encryption};S:${p.ssid};P:${p.password};${p.hidden ? "H:true;" : ""};`;
    }
    case "calendar": {
      const p = data as unknown as CalendarPayload;
      return [
        "BEGIN:VCALENDAR",
        "VERSION:2.0",
        "BEGIN:VEVENT",
        `SUMMARY:${escIcs(p.title)}`,
        `DTSTART:${fmtIcsDate(p.starts)}`,
        `DTEND:${fmtIcsDate(p.ends)}`,
        p.location ? `LOCATION:${escIcs(p.location)}` : "",
        p.description ? `DESCRIPTION:${escIcs(p.description)}` : "",
        "END:VEVENT",
        "END:VCALENDAR",
      ]
        .filter(Boolean)
        .join("\n");
    }
  }
}

export function randomSlug(len = 7) {
  const alphabet = "abcdefghijkmnpqrstuvwxyz23456789";
  let s = "";
  for (let i = 0; i < len; i++) s += alphabet[Math.floor(Math.random() * alphabet.length)];
  return s;
}

export const QR_TYPE_LABELS: Record<QrType, string> = {
  url: "URL",
  redirect: "Custom Redirect (trackable)",
  sms: "SMS",
  vcard: "vCard contact",
  wifi: "Wi-Fi network",
  calendar: "Calendar event",
  connect_card: "Connect Card",
  give_now: "Give Now",
  guest_wifi: "Guest Wi-Fi",
};
