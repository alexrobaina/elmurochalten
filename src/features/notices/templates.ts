// Plantillas de mail por idioma (AD-6, AD-9): voseo en español, "vous" en francés, firma "El Muro".
// Dicen lo mismo que el ticket del sitio: día, hora, personas, tolerancia y, si es compartida, la foto de la mesa.
// Las frases que también usa el sitio salen del diccionario, así el mail y la web nunca dicen cosas distintas.
import { localize } from "@/content/dictionaries";
import { site } from "@/content/site";
import { formatDate } from "@/lib/dates";
import { INTL_LOCALE, type Locale } from "@/lib/i18n";

export type NoticeEvent = "confirmacion" | "modificacion" | "cancelacion";

export type MailData = {
  locale: Locale;
  name: string;
  date: string;
  time: string;
  partySize: number;
  grace: number;
  shared: boolean;
  /** URL absoluta de la foto de la mesa compartida (JPEG de 600 px). */
  photo?: string;
  bookingLink: string;
  linkWhatsapp: string;
  mapLink: string;
};

const TEXTS: Record<Locale, Record<string, string>> = {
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

const fill = (s: string, vars: Record<string, string | number>) => s.replace(/\{(\w+)\}/g, (m, k: string) => (k in vars ? String(vars[k]) : m));

const escape = (s: string) => s.replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c] ?? c);

export const partySizeText = (n: number, locale: Locale) => `${n} ${localize(locale, n === 1 ? "w.p1" : "w.pn")}`;

const WALNUT = "#2E1E15";
const PAPER = "#F7F0E6";
const PEACH = "#F3D8C1";
const LILAC = "#DCD5E4";
const HONEY = "#8E5226";

export function template(event: NoticeEvent, d: MailData): { subject: string; html: string; text: string } {
  const T = TEXTS[d.locale];
  // Sin la coma de es-AR ("sábado, 28 de noviembre"): igual que el ticket del sitio.
  const day = formatDate(d.date, INTL_LOCALE[d.locale], { weekday: "long", day: "numeric", month: "long" }).replace(",", "");
  const vars = { dia: day, hora: d.time, personas: partySizeText(d.partySize, d.locale), nombre: d.name, calle: site.address.street, localidad: site.address.locality };
  const t = (k: string) => fill(T[k], vars);
  const dic = (k: Parameters<typeof localize>[1]) => localize(d.locale, k, { tolerancia_min: d.grace });

  // La modificación tiene el mismo formato que la confirmación (tolerancia, compartida, cómo llegar, cancelar).
  const withDetail = event !== "cancelacion";
  const subject = t(event === "confirmacion" ? "asuntoConfirmacion" : event === "modificacion" ? "asuntoModificacion" : "asuntoCancelacion");
  const main = t(event);
  const shared = withDetail && d.shared;

  const lines = [
    t("hola"),
    "",
    main,
    ...(withDetail ? ["", dic("t.tolerancia")] : []),
    ...(shared ? ["", dic("t.compartida")] : []),
    ...(withDetail ? ["", t("direccion"), `${dic("t.llegar")}: ${d.mapLink}`] : []),
    "",
    `${dic("t.whatsapp")}: ${d.linkWhatsapp}`,
    `${withDetail ? dic("t.cancelar") : t("verReserva")}: ${d.bookingLink}`,
    "",
    T.firma,
  ];

  const button = (href: string, label: string) =>
    `<a href="${escape(href)}" style="display:inline-block;margin:0 8px 8px 0;padding:12px 18px;border:1px solid ${WALNUT};border-radius:999px;color:${WALNUT};text-decoration:none;font-weight:600">${escape(label)}</a>`;
  const p = (s: string, style = "") => `<p style="margin:0 0 14px;${style}">${escape(s)}</p>`;

  const html = `<!doctype html><html lang="${d.locale}"><head><meta charset="utf-8"><title>${escape(subject)}</title></head>
<body style="margin:0;background:${PEACH};padding:24px 12px;font-family:Georgia,'Times New Roman',serif;color:${WALNUT}">
<div style="max-width:560px;margin:0 auto;background:${PAPER};border-radius:24px;padding:28px 24px;font-size:17px;line-height:1.55">
${p(t("hola"))}
${p(main, "font-size:20px")}
${withDetail ? `<p style="margin:0 0 14px;background:${PEACH};border-radius:14px;padding:12px 14px">${escape(dic("t.tolerancia"))}</p>` : ""}
${
  shared
    ? `<div style="background:${LILAC};border-radius:14px;padding:12px;margin:0 0 14px">${
        d.photo ? `<img src="${escape(d.photo)}" width="536" alt="${escape(dic("w.compartidaAlt"))}" style="display:block;width:100%;height:auto;border-radius:10px;margin:0 0 10px">` : ""
      }<p style="margin:0">${escape(dic("t.compartida"))}</p></div>`
    : ""
}
${withDetail ? p(t("direccion")) : ""}
<div style="margin:8px 0 12px">
${withDetail ? button(d.mapLink, dic("t.llegar")) : ""}${button(d.linkWhatsapp, dic("t.whatsapp"))}
</div>
<p style="margin:0 0 18px"><a href="${escape(d.bookingLink)}" style="color:${HONEY};font-weight:700">${escape(withDetail ? dic("t.cancelar") : t("verReserva"))}</a></p>
<p style="margin:0;font-style:italic">${escape(T.firma)}</p>
</div></body></html>`;

  return { subject, html, text: lines.join("\n") };
}
