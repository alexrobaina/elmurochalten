// Salida por WhatsApp (AD-15, AD-18): si la reserva online no está disponible, el cliente
// manda la reserva ya escrita. Sin número cargado en Config, wa.me deja elegir el chat.
import { texto } from "@/content/dictionaries";
import { formatearFecha } from "@/lib/fechas";
import { LOCALE, type Idioma } from "@/lib/i18n";
import type { ResumenReserva } from "./contrato";

export function linkWhatsapp(numero: string, mensaje: string): string {
  const destino = numero.replace(/\D/g, "");
  return `https://wa.me/${destino}?text=${encodeURIComponent(mensaje)}`;
}

export function mensajeReserva(r: ResumenReserva, idioma: Idioma): string {
  const dia = formatearFecha(r.fecha, LOCALE[idioma], { weekday: "long", day: "numeric", month: "long" });
  // "Personas: 3": la etiqueta ya dice qué es el número.
  const base = texto(idioma, "wa.reserva", { dia, hora: r.hora, personas: r.personas, nombre: r.nombre });
  return r.nota ? `${base}\n${texto(idioma, "wa.nota", { nota: r.nota })}` : base;
}

export const linkReservaWhatsapp = (numero: string, r: ResumenReserva, idioma: Idioma) =>
  linkWhatsapp(numero, mensajeReserva(r, idioma));

export const linkGrupoWhatsapp = (numero: string, max: number, idioma: Idioma) =>
  linkWhatsapp(numero, texto(idioma, "wa.grupo", { max }));
