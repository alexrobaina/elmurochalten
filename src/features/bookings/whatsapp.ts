// Salida por WhatsApp (AD-15, AD-18): si la reserva online no está disponible, el cliente
// manda la reserva ya escrita. Sin número cargado en Config, wa.me deja elegir el chat.
import { localize } from "@/content/dictionaries";
import { formatDate } from "@/lib/dates";
import { INTL_LOCALE, type Locale } from "@/lib/i18n";
import type { BookingSummary } from "./contract";
import type { Booking } from "./types";

export function linkWhatsapp(number: string, message: string): string {
  const destination = number.replace(/\D/g, "");
  return `https://wa.me/${destination}?text=${encodeURIComponent(message)}`;
}

export function bookingMessage(r: BookingSummary, locale: Locale): string {
  const day = formatDate(r.date, INTL_LOCALE[locale], { weekday: "long", day: "numeric", month: "long" });
  // "Personas: 3": la etiqueta ya dice qué es el número.
  const base = localize(locale, "wa.reserva", { dia: day, hora: r.time, personas: r.partySize, nombre: r.name });
  return r.note ? `${base}\n${localize(locale, "wa.nota", { nota: r.note })}` : base;
}

export const bookingWhatsappLink = (number: string, r: BookingSummary, locale: Locale) =>
  linkWhatsapp(number, bookingMessage(r, locale));

export const groupWhatsappLink = (number: string, max: number, locale: Locale) =>
  linkWhatsapp(number, localize(locale, "wa.grupo", { max }));

/** Plantillas de WhatsApp del panel al cliente (`wa.p.*`), en el idioma de la reserva (AD-6). Solo links wa.me. */
export type WhatsappEvent = "confirmacion" | "recordatorio" | "cerrado" | "modificacion" | "cancelacion";

type WhatsappData = Pick<Booking, "name" | "date" | "time" | "partySize" | "locale">;

export function panelMessage(event: WhatsappEvent, r: WhatsappData, graceMin: number): string {
  const day = formatDate(r.date, INTL_LOCALE[r.locale], { weekday: "long", day: "numeric", month: "long" }).replace(",", "");
  const partySize = `${r.partySize} ${localize(r.locale, r.partySize === 1 ? "w.p1" : "w.pn")}`;
  return localize(r.locale, `wa.p.${event}`, { nombre: r.name, personas: partySize, dia: day, hora: r.time, tolerancia_min: graceMin });
}

/** Link wa.me al teléfono del cliente con la plantilla del evento. */
export const customerWhatsappLink = (event: WhatsappEvent, r: WhatsappData & Pick<Booking, "phone">, graceMin: number) =>
  linkWhatsapp(r.phone, panelMessage(event, r, graceMin));
