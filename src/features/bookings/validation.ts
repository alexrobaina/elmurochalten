// Widget input validation (server only: uses zod and libphonenumber).
import { parsePhoneNumberFromString } from "libphonenumber-js/min";
import { z } from "zod";
import { isDate, isTime } from "@/lib/dates";
import { isLocale, LOCALES, type Locale } from "@/lib/i18n";
import type { BookingInput } from "./contract";

/**
 * Normalizes a phone number to E.164. In Spanish, Argentina is the default country; in English and French the number
 * must include its country code (start with +), as the widget asks.
 */
export function normalizePhone(value: string, locale: Locale = "es"): string | null {
  if (locale !== "es" && !value.trim().startsWith("+")) return null;
  const n = parsePhoneNumberFromString(value, "AR");
  return n && n.isValid() ? n.number : null;
}

/** HTML form checkbox: "1", "on" or "true" is checked; absent is not. */
const checkbox = z.preprocess((v) => v === true || v === "1" || v === "on" || v === "true", z.boolean());

const cleanText = (max: number) => z.string().trim().min(1).max(max);

/** Input schema; the phone is validated according to the page's locale. */
export const bookingInputSchema = (locale: Locale) => z.object({
  requestId: z.string().regex(/^[0-9A-HJKMNP-TV-Z]{26}$/, "ULID"),
  date: z.string().refine(isDate, "date"),
  time: z.string().refine(isTime, "time"),
  partySize: z.coerce.number().int().min(1).max(100),
  name: cleanText(80),
  phone: z.string().transform((v, ctx) => {
    const e164 = normalizePhone(v, locale);
    if (!e164) {
      ctx.addIssue({ code: "custom", message: "phone" });
      return z.NEVER;
    }
    return e164;
  }),
  email: z.string().trim().pipe(z.email().max(120)),
  locale: z.enum(LOCALES),
  note: z
    .string()
    .trim()
    .max(500)
    .optional()
    .transform((v) => (v ? v : undefined)),
  acceptShared: checkbox,
});

export type ValidationResult = { ok: true; data: BookingInput } | { ok: false; fields: string[] };

export function validateBookingInput(data: Record<string, unknown>): ValidationResult {
  const r = bookingInputSchema(isLocale(data.locale) ? data.locale : "es").safeParse(data);
  if (r.success) return { ok: true, data: r.data };
  return { ok: false, fields: [...new Set(r.error.issues.map((i) => String(i.path[0])))] };
}
