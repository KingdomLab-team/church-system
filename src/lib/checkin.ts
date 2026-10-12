// Client-safe helpers for check-in

const ALPHABET = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";

export function generateSecurityCode(length = 4): string {
  let out = "";
  const arr = new Uint32Array(length);
  if (typeof crypto !== "undefined" && crypto.getRandomValues) {
    crypto.getRandomValues(arr);
    for (let i = 0; i < length; i++) out += ALPHABET[arr[i] % ALPHABET.length];
  } else {
    for (let i = 0; i < length; i++) out += ALPHABET[Math.floor(Math.random() * ALPHABET.length)];
  }
  return out;
}

export function maskCode(code: string): string {
  if (!code) return "";
  return code.slice(0, 2) + "*".repeat(Math.max(0, code.length - 2));
}

export function ageInMonths(dob: string | null | undefined, ref: Date = new Date()): number | null {
  if (!dob) return null;
  const d = new Date(dob);
  if (isNaN(d.getTime())) return null;
  return (
    (ref.getFullYear() - d.getFullYear()) * 12 +
    (ref.getMonth() - d.getMonth()) -
    (ref.getDate() < d.getDate() ? 1 : 0)
  );
}

export function ageLabel(dob: string | null | undefined): string {
  const months = ageInMonths(dob);
  if (months == null) return "—";
  if (months < 24) return `${months} mo`;
  return `${Math.floor(months / 12)} yr`;
}

export function suggestRoomId(
  dob: string | null | undefined,
  rooms: {
    id: string;
    min_age_months: number | null;
    max_age_months: number | null;
    sort_order: number;
  }[],
): string | null {
  const m = ageInMonths(dob);
  if (m == null) return rooms[0]?.id ?? null;
  const sorted = [...rooms].sort((a, b) => a.sort_order - b.sort_order);
  const match = sorted.find(
    (r) => (r.min_age_months ?? 0) <= m && (r.max_age_months ?? 99 * 12) >= m,
  );
  return match?.id ?? sorted[0]?.id ?? null;
}

// Levenshtein for restricted-pickup fuzzy match
export function fuzzyNameMatch(input: string, name: string, maxDistance = 2): boolean {
  const a = input.trim().toLowerCase();
  const b = name.trim().toLowerCase();
  if (!a || !b) return false;
  if (a === b) return true;
  if (b.includes(a) || a.includes(b)) return true;
  // Levenshtein
  const m = a.length;
  const n = b.length;
  if (Math.abs(m - n) > maxDistance) return false;
  const dp = Array.from({ length: m + 1 }, () => new Array(n + 1).fill(0));
  for (let i = 0; i <= m; i++) dp[i][0] = i;
  for (let j = 0; j <= n; j++) dp[0][j] = j;
  for (let i = 1; i <= m; i++) {
    for (let j = 1; j <= n; j++) {
      const cost = a[i - 1] === b[j - 1] ? 0 : 1;
      dp[i][j] = Math.min(dp[i - 1][j] + 1, dp[i][j - 1] + 1, dp[i - 1][j - 1] + cost);
    }
  }
  return dp[m][n] <= maxDistance;
}

export function todayISO(): string {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
}

export function dayNumber(serviceDate: string): number {
  // returns 1-based day count (today = 1, yesterday = 2, etc)
  const today = new Date(todayISO());
  const sd = new Date(serviceDate);
  const ms = today.getTime() - sd.getTime();
  return Math.max(1, Math.floor(ms / (1000 * 60 * 60 * 24)) + 1);
}
