// Plantillas de mail por idioma (AD-6, AD-9): voseo en español, "vous" en francés, firma "El Muro".
// Dicen lo mismo que el ticket del sitio: día, hora, personas, tolerancia y, si es compartida, la foto de la mesa.
// Las frases que también usa el sitio salen del diccionario, así el mail y la web nunca dicen cosas distintas.
import { texto } from "@/content/dictionaries";
import { site } from "@/content/site";
import { formatearFecha } from "@/lib/fechas";
import { LOCALE, type Idioma } from "@/lib/i18n";

export type EventoAviso = "confirmacion" | "modificacion" | "cancelacion";

export type DatosMail = {
  idioma: Idioma;
  nombre: string;
  fecha: string;
  hora: string;
  personas: number;
  tolerancia: number;
  compartida: boolean;
  /** URL absoluta de la foto de la mesa compartida (JPEG de 600 px). */
  foto?: string;
  linkReserva: string;
  linkWhatsapp: string;
  linkMapa: string;
};

const TEXTOS: Record<Idioma, Record<string, string>> = {
  es: {
    asuntoConfirmacion: "Tu mesa en El Muro: {dia}, {hora}",
    asuntoCancelacion: "Cancelamos tu reserva en El Muro",
    asuntoModificacion: "Cambiamos tu reserva en El Muro: {dia}, {hora}",
    hola: "Hola {nombre},",
    confirmacion: "Te esperamos el {dia} a las {hora}. Mesa para {personas}.",
    modificacion: "Cambiamos tu reserva: ahora te esperamos el {dia} a las {hora}. Mesa para {personas}.",
    cancelacion: "Cancelamos tu reserva del {dia} a las {hora}, para {personas}. Si querés otra fecha, reservá en la web o escribinos por WhatsApp.",
    direccion: "Estamos en {calle}, {localidad}.",
    verReserva: "Ver la reserva",
    firma: "El Muro",
  },
  en: {
    asuntoConfirmacion: "Your table at El Muro: {dia}, {hora}",
    asuntoCancelacion: "Your El Muro booking is cancelled",
    asuntoModificacion: "Your El Muro booking has changed: {dia}, {hora}",
    hola: "Hi {nombre},",
    confirmacion: "See you on {dia} at {hora}. Table for {personas}.",
    modificacion: "We changed your booking: see you on {dia} at {hora}. Table for {personas}.",
    cancelacion: "We cancelled your booking for {dia} at {hora}, for {personas}. If you want another date, book on our website or message us on WhatsApp.",
    direccion: "We are at {calle}, {localidad}.",
    verReserva: "View your booking",
    firma: "El Muro",
  },
  fr: {
    asuntoConfirmacion: "Votre table à El Muro : {dia}, {hora}",
    asuntoCancelacion: "Votre réservation à El Muro est annulée",
    asuntoModificacion: "Votre réservation à El Muro a changé : {dia}, {hora}",
    hola: "Bonjour {nombre},",
    confirmacion: "Nous vous attendons le {dia} à {hora}. Table pour {personas}.",
    modificacion: "Nous avons modifié votre réservation : nous vous attendons le {dia} à {hora}. Table pour {personas}.",
    cancelacion: "Nous avons annulé votre réservation du {dia} à {hora}, pour {personas}. Si vous souhaitez une autre date, réservez sur notre site ou écrivez-nous sur WhatsApp.",
    direccion: "Nous sommes au {calle}, {localidad}.",
    verReserva: "Voir la réservation",
    firma: "El Muro",
  },
};

const rellenar = (s: string, vars: Record<string, string | number>) => s.replace(/\{(\w+)\}/g, (m, k: string) => (k in vars ? String(vars[k]) : m));

const escapar = (s: string) => s.replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c] ?? c);

export const personasTexto = (n: number, idioma: Idioma) => `${n} ${texto(idioma, n === 1 ? "w.p1" : "w.pn")}`;

const NOGAL = "#2E1E15";
const PAPEL = "#F7F0E6";
const DURAZNO = "#F3D8C1";
const LILA = "#DCD5E4";
const MIEL = "#8E5226";

export function plantilla(evento: EventoAviso, d: DatosMail): { asunto: string; html: string; texto: string } {
  const T = TEXTOS[d.idioma];
  // Sin la coma de es-AR ("sábado, 28 de noviembre"): igual que el ticket del sitio.
  const dia = formatearFecha(d.fecha, LOCALE[d.idioma], { weekday: "long", day: "numeric", month: "long" }).replace(",", "");
  const vars = { dia, hora: d.hora, personas: personasTexto(d.personas, d.idioma), nombre: d.nombre, calle: site.direccion.calle, localidad: site.direccion.localidad };
  const t = (k: string) => rellenar(T[k], vars);
  const dic = (k: Parameters<typeof texto>[1]) => texto(d.idioma, k, { tolerancia_min: d.tolerancia });

  // La modificación tiene el mismo formato que la confirmación (tolerancia, compartida, cómo llegar, cancelar).
  const conDetalle = evento !== "cancelacion";
  const asunto = t(evento === "confirmacion" ? "asuntoConfirmacion" : evento === "modificacion" ? "asuntoModificacion" : "asuntoCancelacion");
  const principal = t(evento);
  const compartida = conDetalle && d.compartida;

  const lineas = [
    t("hola"),
    "",
    principal,
    ...(conDetalle ? ["", dic("t.tolerancia")] : []),
    ...(compartida ? ["", dic("t.compartida")] : []),
    ...(conDetalle ? ["", t("direccion"), `${dic("t.llegar")}: ${d.linkMapa}`] : []),
    "",
    `${dic("t.whatsapp")}: ${d.linkWhatsapp}`,
    `${conDetalle ? dic("t.cancelar") : t("verReserva")}: ${d.linkReserva}`,
    "",
    T.firma,
  ];

  const boton = (href: string, etiqueta: string) =>
    `<a href="${escapar(href)}" style="display:inline-block;margin:0 8px 8px 0;padding:12px 18px;border:1px solid ${NOGAL};border-radius:999px;color:${NOGAL};text-decoration:none;font-weight:600">${escapar(etiqueta)}</a>`;
  const p = (s: string, estilo = "") => `<p style="margin:0 0 14px;${estilo}">${escapar(s)}</p>`;

  const html = `<!doctype html><html lang="${d.idioma}"><head><meta charset="utf-8"><title>${escapar(asunto)}</title></head>
<body style="margin:0;background:${DURAZNO};padding:24px 12px;font-family:Georgia,'Times New Roman',serif;color:${NOGAL}">
<div style="max-width:560px;margin:0 auto;background:${PAPEL};border-radius:24px;padding:28px 24px;font-size:17px;line-height:1.55">
${p(t("hola"))}
${p(principal, "font-size:20px")}
${conDetalle ? `<p style="margin:0 0 14px;background:${DURAZNO};border-radius:14px;padding:12px 14px">${escapar(dic("t.tolerancia"))}</p>` : ""}
${
  compartida
    ? `<div style="background:${LILA};border-radius:14px;padding:12px;margin:0 0 14px">${
        d.foto ? `<img src="${escapar(d.foto)}" width="536" alt="${escapar(dic("w.compartidaAlt"))}" style="display:block;width:100%;height:auto;border-radius:10px;margin:0 0 10px">` : ""
      }<p style="margin:0">${escapar(dic("t.compartida"))}</p></div>`
    : ""
}
${conDetalle ? p(t("direccion")) : ""}
<div style="margin:8px 0 12px">
${conDetalle ? boton(d.linkMapa, dic("t.llegar")) : ""}${boton(d.linkWhatsapp, dic("t.whatsapp"))}
</div>
<p style="margin:0 0 18px"><a href="${escapar(d.linkReserva)}" style="color:${MIEL};font-weight:700">${escapar(conDetalle ? dic("t.cancelar") : t("verReserva"))}</a></p>
<p style="margin:0;font-style:italic">${escapar(T.firma)}</p>
</div></body></html>`;

  return { asunto, html, texto: lineas.join("\n") };
}
