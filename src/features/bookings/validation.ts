// Validación de la entrada del widget (solo servidor: usa zod y libphonenumber).
import { parsePhoneNumberFromString } from "libphonenumber-js/min";
import { z } from "zod";
import { isDate, isTime } from "@/lib/dates";
import { isLocale, LOCALES, type Locale } from "@/lib/i18n";
import type { BookingInput } from "./contract";

/**
 * Normaliza un teléfono a E.164. En español, Argentina es el país por defecto; en inglés y francés el número
 * tiene que traer su código de país (empezar con +), como pide el widget.
 */
export function normalizePhone(value: string, locale: Locale = "es"): string | null {
  if (locale !== "es" && !value.trim().startsWith("+")) return null;
  const n = parsePhoneNumberFromString(value, "AR");
  return n && n.isValid() ? n.number : null;
}

/** Casilla de un formulario HTML: "1", "on" o "true" tildada; ausente, no. */
const checkbox = z.preprocess((v) => v === true || v === "1" || v === "on" || v === "true", z.boolean());

const cleanText = (max: number) => z.string().trim().min(1).max(max);

/** Esquema de la entrada; el teléfono se valida según el idioma de la página. */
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
