// Mail templates per locale (AD-6, AD-9): voseo in Spanish, "vous" in French, "Sie" in German, "você" in Portuguese,
// signed "El Muro". A booking keeps its locale even if the owner switches that language off on the site.
// They say the same as the site's ticket: day, time, party size, grace and, if shared, the table photo.
// Phrases the site also uses come from the dictionary, so the mail and the web never say different things.
import { localize } from "@/content/dictionaries";
import { site } from "@/content/site";
import { weekdayDate } from "@/lib/dates";
import { DIR, INTL_LOCALE, LANG_TAG, type Locale } from "@/lib/i18n";

export type NoticeEvent = "confirmacion" | "modificacion" | "cancelacion";

export type MailData = {
  locale: Locale;
  name: string;
  date: string;
  time: string;
  partySize: number;
  grace: number;
  shared: boolean;
  /** Absolute URL of the shared table photo (600 px JPEG). */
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
  de: {
    asuntoConfirmacion: "Ihr Tisch im El Muro: {dia}, {hora} Uhr",
    asuntoCancelacion: "Ihre Reservierung im El Muro wurde storniert",
    asuntoModificacion: "Ihre Reservierung im El Muro wurde geändert: {dia}, {hora} Uhr",
    hola: "Hallo {nombre},",
    confirmacion: "Wir erwarten Sie am {dia} um {hora} Uhr. Tisch für {personas}.",
    modificacion: "Wir haben Ihre Reservierung geändert: Wir erwarten Sie jetzt am {dia} um {hora} Uhr. Tisch für {personas}.",
    cancelacion: "Wir haben Ihre Reservierung am {dia} um {hora} Uhr für {personas} storniert. Wenn Sie einen anderen Termin möchten, reservieren Sie auf unserer Website oder schreiben Sie uns auf WhatsApp.",
    direccion: "Unsere Adresse: {calle}, {localidad}.",
    verReserva: "Reservierung ansehen",
    firma: "El Muro",
  },
  pt: {
    asuntoConfirmacion: "Sua mesa no El Muro: {dia}, {hora}",
    asuntoCancelacion: "Cancelamos sua reserva no El Muro",
    asuntoModificacion: "Mudamos sua reserva no El Muro: {dia}, {hora}",
    hola: "Olá, {nombre},",
    confirmacion: "Esperamos você {no_dia}, às {hora}. Mesa para {personas}.",
    modificacion: "Mudamos sua reserva: agora esperamos você {no_dia}, às {hora}. Mesa para {personas}.",
    cancelacion: "Cancelamos sua reserva de {dia} às {hora}, para {personas}. Se quiser outra data, reserve pelo site ou fale com a gente no WhatsApp.",
    direccion: "Estamos na {calle}, {localidad}.",
    verReserva: "Ver a reserva",
    firma: "El Muro",
  },
  zh: {
    asuntoConfirmacion: "您在 El Muro 的餐桌：{dia} {hora}",
    asuntoCancelacion: "您在 El Muro 的预订已取消",
    asuntoModificacion: "您在 El Muro 的预订已更改：{dia} {hora}",
    hola: "{nombre}，您好：",
    confirmacion: "{dia} {hora}，我们恭候您的光临。用餐人数：{personas}。",
    modificacion: "您的预订已更改：{dia} {hora}，我们恭候您的光临。用餐人数：{personas}。",
    cancelacion: "您 {dia} {hora} 的预订（{personas}）已取消。如需改约其他日期，请在官网重新预订，或通过 WhatsApp 联系我们。",
    direccion: "我们的地址：{calle}，{localidad}。",
    verReserva: "查看预订",
    firma: "El Muro",
  },
  ru: {
    asuntoConfirmacion: "Ваш столик в El Muro: {dia}, {hora}",
    asuntoCancelacion: "Ваша бронь в El Muro отменена",
    asuntoModificacion: "Ваша бронь в El Muro изменена: {dia}, {hora}",
    hola: "Здравствуйте, {nombre}!",
    confirmacion: "Ждём вас: {dia}, {hora}. Столик на {personas}.",
    modificacion: "Мы изменили вашу бронь. Теперь ждём вас: {dia}, {hora}. Столик на {personas}.",
    cancelacion: "Мы отменили вашу бронь на {personas} ({dia}, {hora}). Если хотите выбрать другую дату, забронируйте столик на сайте или напишите нам в WhatsApp.",
    direccion: "Наш адрес: {calle}, {localidad}.",
    verReserva: "Посмотреть бронь",
    firma: "El Muro",
  },
  he: {
    asuntoConfirmacion: "השולחן שלכם ב-El Muro: {dia}, {hora}",
    asuntoCancelacion: "ההזמנה שלכם ב-El Muro בוטלה",
    asuntoModificacion: "ההזמנה שלכם ב-El Muro עודכנה: {dia}, {hora}",
    hola: "שלום {nombre},",
    confirmacion: "נתראה ב{dia} בשעה {hora}. שולחן ל-{personas}.",
    modificacion: "עדכנו את ההזמנה: נתראה ב{dia} בשעה {hora}. שולחן ל-{personas}.",
    cancelacion: "ביטלנו את ההזמנה ל{dia} בשעה {hora}, ל-{personas}. כדי לבחור תאריך אחר, אפשר להזמין באתר או לכתוב לנו ב-WhatsApp.",
    direccion: "אנחנו ב-{calle}, {localidad}.",
    verReserva: "לצפייה בהזמנה",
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
  // Without the es-AR comma ("sábado, 28 de noviembre"): same as the site's ticket.
  const day = weekdayDate(d.date, INTL_LOCALE[d.locale]);
  // Portuguese takes the weekday with its article: "na sexta-feira", "no sábado".
  const vars = { dia: day, no_dia: `${/^(sábado|domingo)/.test(day) ? "no" : "na"} ${day}`, hora: d.time, personas: partySizeText(d.partySize, d.locale), nombre: d.name, calle: site.address.street, localidad: site.address.locality };
  const t = (k: string) => fill(T[k], vars);
  const dic = (k: Parameters<typeof localize>[1]) => localize(d.locale, k, { tolerancia_min: d.grace });

  // A modification has the same format as a confirmation (grace, shared, directions, cancel).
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

  const html = `<!doctype html><html lang="${LANG_TAG[d.locale]}" dir="${DIR[d.locale]}"><head><meta charset="utf-8"><title>${escape(subject)}</title></head>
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
