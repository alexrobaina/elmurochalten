// Link de la página de la reserva, para cancelarla desde el mail (AD-5). Solo servidor.
// Lo arma únicamente cancelLink: HMAC del id con RESERVAS_SECRET. Ruta: prefijo del idioma + reserva/{id}?f={firma}.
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

/** Ruta relativa de la página de la reserva, en el idioma de la reserva. */
export const bookingPath = (r: Pick<Booking, "id" | "locale">, secret: string) =>
  `${LOCALE_PREFIX[r.locale]}/reserva/${encodeURIComponent(r.id)}?f=${sign(r.id, secret)}`;

/** URL absoluta para el mail y el ticket. */
export const cancelLink = (r: Pick<Booking, "id" | "locale">, { secret, base }: { secret: string; base: string }) =>
  `${base.replace(/\/+$/, "")}${bookingPath(r, secret)}`;
