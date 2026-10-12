// Lightweight US address normalization for household matching.
// Goal: produce a stable canonical key so two members entering the same
// address with minor formatting differences land in the same household.

export interface AddressParts {
  line1?: string | null;
  line2?: string | null;
  city?: string | null;
  state?: string | null;
  postal_code?: string | null;
}

const STREET_TYPES: Record<string, string> = {
  street: "st",
  str: "st",
  st: "st",
  avenue: "ave",
  av: "ave",
  ave: "ave",
  boulevard: "blvd",
  blvd: "blvd",
  road: "rd",
  rd: "rd",
  drive: "dr",
  dr: "dr",
  lane: "ln",
  ln: "ln",
  court: "ct",
  ct: "ct",
  circle: "cir",
  cir: "cir",
  place: "pl",
  pl: "pl",
  highway: "hwy",
  hwy: "hwy",
  parkway: "pkwy",
  pkwy: "pkwy",
  terrace: "ter",
  ter: "ter",
  trail: "trl",
  trl: "trl",
  way: "way",
  square: "sq",
  sq: "sq",
};

const DIRECTIONALS: Record<string, string> = {
  north: "n",
  n: "n",
  south: "s",
  s: "s",
  east: "e",
  e: "e",
  west: "w",
  w: "w",
  northeast: "ne",
  ne: "ne",
  northwest: "nw",
  nw: "nw",
  southeast: "se",
  se: "se",
  southwest: "sw",
  sw: "sw",
};

const UNIT_DESIGNATORS: Record<string, string> = {
  apartment: "apt",
  apt: "apt",
  "#": "apt",
  no: "apt",
  number: "apt",
  suite: "ste",
  ste: "ste",
  unit: "unit",
  building: "bldg",
  bldg: "bldg",
  floor: "fl",
  fl: "fl",
};

const STATE_ABBR: Record<string, string> = {
  alabama: "al",
  alaska: "ak",
  arizona: "az",
  arkansas: "ar",
  california: "ca",
  colorado: "co",
  connecticut: "ct",
  delaware: "de",
  florida: "fl",
  georgia: "ga",
  hawaii: "hi",
  idaho: "id",
  illinois: "il",
  indiana: "in",
  iowa: "ia",
  kansas: "ks",
  kentucky: "ky",
  louisiana: "la",
  maine: "me",
  maryland: "md",
  massachusetts: "ma",
  michigan: "mi",
  minnesota: "mn",
  mississippi: "ms",
  missouri: "mo",
  montana: "mt",
  nebraska: "ne",
  nevada: "nv",
  "new hampshire": "nh",
  "new jersey": "nj",
  "new mexico": "nm",
  "new york": "ny",
  "north carolina": "nc",
  "north dakota": "nd",
  ohio: "oh",
  oklahoma: "ok",
  oregon: "or",
  pennsylvania: "pa",
  "rhode island": "ri",
  "south carolina": "sc",
  "south dakota": "sd",
  tennessee: "tn",
  texas: "tx",
  utah: "ut",
  vermont: "vt",
  virginia: "va",
  washington: "wa",
  "west virginia": "wv",
  wisconsin: "wi",
  wyoming: "wy",
};

function normToken(t: string): string {
  const lower = t.toLowerCase();
  return STREET_TYPES[lower] ?? DIRECTIONALS[lower] ?? UNIT_DESIGNATORS[lower] ?? lower;
}

function normalizeLine(line: string): string {
  // Replace # with " apt " then strip punctuation
  const cleaned = line
    .replace(/#/g, " apt ")
    .replace(/[.,]/g, " ")
    .replace(/\s+/g, " ")
    .trim()
    .toLowerCase();
  if (!cleaned) return "";
  return cleaned.split(" ").map(normToken).filter(Boolean).join(" ");
}

function normalizeState(state: string): string {
  const s = state.trim().toLowerCase();
  if (s.length === 2) return s;
  return STATE_ABBR[s] ?? s.replace(/\s+/g, " ");
}

function normalizeZip(zip: string): string {
  // Use 5-digit base only for matching
  const digits = zip.replace(/\D/g, "");
  return digits.slice(0, 5);
}

export function normalizeAddress(parts: AddressParts): string {
  const line1 = normalizeLine(parts.line1 ?? "");
  const line2 = normalizeLine(parts.line2 ?? "");
  const city = (parts.city ?? "").trim().toLowerCase().replace(/\s+/g, " ");
  const state = normalizeState(parts.state ?? "");
  const zip = normalizeZip(parts.postal_code ?? "");
  const segments = [line1, line2, city, state, zip].filter(Boolean);
  return segments.join(" | ");
}

export function formatAddressDisplay(parts: AddressParts): string {
  const line1 = (parts.line1 ?? "").trim();
  const line2 = (parts.line2 ?? "").trim();
  const cityStateZip = [
    (parts.city ?? "").trim(),
    [(parts.state ?? "").trim(), (parts.postal_code ?? "").trim()].filter(Boolean).join(" "),
  ]
    .filter(Boolean)
    .join(", ");
  return [line1, line2, cityStateZip].filter(Boolean).join("\n");
}

export function isAddressComplete(parts: AddressParts): boolean {
  return Boolean(
    (parts.line1 ?? "").trim() &&
    (parts.city ?? "").trim() &&
    (parts.state ?? "").trim() &&
    (parts.postal_code ?? "").trim(),
  );
}
