// Link de la página de la reserva, para cancelarla desde el mail (AD-5). Solo servidor.
// Lo arma únicamente linkCancelacion: HMAC del id con RESERVAS_SECRET. Ruta: prefijo del idioma + reserva/{id}?f={firma}.
import { createHmac, timingSafeEqual } from "node:crypto";
import type { Idioma } from "@/lib/i18n";
import type { Reserva } from "./tipos";

const PREFIJO: Record<Idioma, string> = { es: "", en: "/en", fr: "/fr" };

export const firmar = (id: string, secreto: string) => createHmac("sha256", secreto).update(id).digest("base64url");

export function firmaValida(id: string, firma: string, secreto: string): boolean {
  if (!id || !firma) return false;
  const a = Buffer.from(firmar(id, secreto));
  const b = Buffer.from(firma);
  return a.length === b.length && timingSafeEqual(a, b);
}

/** Ruta relativa de la página de la reserva, en el idioma de la reserva. */
export const rutaReserva = (r: Pick<Reserva, "id" | "idioma">, secreto: string) =>
  `${PREFIJO[r.idioma]}/reserva/${encodeURIComponent(r.id)}?f=${firmar(r.id, secreto)}`;

/** URL absoluta para el mail y el ticket. */
export const linkCancelacion = (r: Pick<Reserva, "id" | "idioma">, { secreto, base }: { secreto: string; base: string }) =>
  `${base.replace(/\/+$/, "")}${rutaReserva(r, secreto)}`;
