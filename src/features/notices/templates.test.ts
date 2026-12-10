import { describe, expect, it } from "vitest";
import { LOCALES } from "@/lib/i18n";
import { template, type MailData } from "./templates";

const data: MailData = {
  locale: "es",
  name: "Lucía <b>",
  date: "2026-11-27",
  time: "19:00",
  partySize: 1,
  grace: 15,
  shared: true,
  photo: "https://elmuro.test/img/salon-600.jpg",
  bookingLink: "https://elmuro.test/reserva/X?f=y",
  linkWhatsapp: "https://wa.me/549?text=x",
  mapLink: "https://maps.example/x",
};

describe("mail templates (AD-6)", () => {
  it("confirmation: day, time, party size, grace, shared with photo, cancel link and WhatsApp", () => {
    const m = template("confirmacion", data);
    expect(m.subject).toBe("Tu mesa en El Muro: viernes 27 de noviembre, 19:00");
    for (const part of ["viernes 27 de noviembre a las 19:00", "1 persona", "Te guardamos la mesa 15 minutos", "mesa compartida", data.bookingLink, data.linkWhatsapp, "El Muro"])
      expect(m.text).toContain(part);
    expect(m.html).toContain(`src="${data.photo}"`);
    expect(m.html).toContain("Lucía &lt;b&gt;");
    expect(m.html).not.toContain("<b>");
  });

  it("in English and in French, with vous", () => {
    expect(template("confirmacion", { ...data, locale: "en", shared: false }).text).toContain("We hold your table for 15 minutes");
    const fr = template("confirmacion", { ...data, locale: "fr", partySize: 2 });
    expect(fr.text).toContain("Nous vous attendons le vendredi 27 novembre à 19:00. Table pour 2 personnes.");
    expect(fr.text).toContain("Annuler la réservation");
  });

  it("every locale: a template for each event, in its language and direction (bookings keep their locale even if it's switched off)", () => {
    for (const locale of LOCALES) {
      for (const event of ["confirmacion", "modificacion", "cancelacion"] as const) {
        const m = template(event, { ...data, locale });
        expect(m.subject, `${locale} ${event}`).not.toMatch(/\{\w+\}/);
        expect(m.text, `${locale} ${event}`).not.toMatch(/\{\w+\}/);
        expect(m.text).toContain("El Muro");
      }
    }
    const de = template("confirmacion", { ...data, locale: "de", partySize: 2 });
    expect(de.text).toContain("Wir erwarten Sie am Freitag, 27. November um 19:00 Uhr. Tisch für 2 Personen.");
    expect(de.subject).toBe("Ihr Tisch im El Muro: Freitag, 27. November, 19:00 Uhr");
    expect(template("confirmacion", { ...data, locale: "pt", partySize: 2 }).text).toContain("Esperamos você na sexta-feira, 27 de novembro, às 19:00. Mesa para 2 pessoas.");
    expect(template("modificacion", { ...data, locale: "pt", date: "2026-11-28" }).text).toContain("agora esperamos você no sábado, 28 de novembro, às 19:00.");
    // Spanish keeps its form, without Intl's comma.
    expect(template("confirmacion", data).text).toContain("viernes 27 de noviembre a las 19:00");
    expect(de.html).toContain('<html lang="de" dir="ltr">');
    expect(template("confirmacion", { ...data, locale: "he" }).html).toContain('<html lang="he" dir="rtl">');
    expect(template("confirmacion", { ...data, locale: "pt" }).html).toContain('<html lang="pt-BR"');
  });

  it("cancellation: no grace period or photo", () => {
    const m = template("cancelacion", data);
    expect(m.subject).toBe("Cancelamos tu reserva en El Muro");
    expect(m.text).not.toContain("minutos");
    expect(m.html).not.toContain("<img");
  });
});
