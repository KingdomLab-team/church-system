import { z } from "zod";

/**
 * Lenient client-side email format check:
 *  - has "@"
 *  - a "." somewhere after the "@"
 *  - at least 2 letters after that "."
 */
const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[A-Za-z]{2,}$/;

export function isLikelyEmail(value: unknown): boolean {
  if (typeof value !== "string") return false;
  return EMAIL_RE.test(value.trim());
}

export const EMAIL_ERROR = "Please enter a valid email address";

export const emailZod = z.string().trim().refine(isLikelyEmail, { message: EMAIL_ERROR });
