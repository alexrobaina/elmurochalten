// Link to the booking page, to cancel it from the mail (AD-5). Server only.
// Built only by cancelLink: HMAC of the id with RESERVAS_SECRET. Path: locale prefix + reserva/{id}?f={signature}.
import { createHmac, timingSafeEqual } from "node:crypto";
import type { Locale } from "@/lib/i18n";
import type { Booking } from "./types";

const LOCALE_PREFIX: Record<Locale, string> = { es: "", en: "/en", fr: "/fr" };

export const sign = (id: string, secret: string) => createHmac("sha256", secret).update(id).digest("base64url");

export function isValidSignature(id: string, signature: string, secret: string): boolean {
  if (!id || !signature) return false;
  const a = Buffer.from(sign(id, secret));
  const b = Buffer.from(signature);
  return a.length === b.length && timingSafeEqual(a, b);
}

/** Relative path of the booking page, in the booking's locale. */
export const bookingPath = (r: Pick<Booking, "id" | "locale">, secret: string) =>
  `${LOCALE_PREFIX[r.locale]}/reserva/${encodeURIComponent(r.id)}?f=${sign(r.id, secret)}`;

/** Absolute URL for the mail and the ticket. */
export const cancelLink = (r: Pick<Booking, "id" | "locale">, { secret, base }: { secret: string; base: string }) =>
  `${base.replace(/\/+$/, "")}${bookingPath(r, secret)}`;
