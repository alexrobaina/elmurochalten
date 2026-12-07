import { describe, expect, it } from "vitest";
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

describe("plantillas de mail (AD-6)", () => {
  it("confirmación: día, hora, personas, tolerancia, compartida con foto, link de cancelación y WhatsApp", () => {
    const m = template("confirmacion", data);
    expect(m.subject).toBe("Tu mesa en El Muro: viernes 27 de noviembre, 19:00");
    for (const part of ["viernes 27 de noviembre a las 19:00", "1 persona", "Te guardamos la mesa 15 minutos", "mesa compartida", data.bookingLink, data.linkWhatsapp, "El Muro"])
      expect(m.text).toContain(part);
    expect(m.html).toContain(`src="${data.photo}"`);
    expect(m.html).toContain("Lucía &lt;b&gt;");
    expect(m.html).not.toContain("<b>");
  });

  it("en inglés y en francés, con vous", () => {
    expect(template("confirmacion", { ...data, locale: "en", shared: false }).text).toContain("We hold your table for 15 minutes");
    const fr = template("confirmacion", { ...data, locale: "fr", partySize: 2 });
    expect(fr.text).toContain("Nous vous attendons le vendredi 27 novembre à 19:00. Table pour 2 personnes.");
    expect(fr.text).toContain("Annuler la réservation");
  });

  it("cancelación: sin tolerancia ni foto", () => {
    const m = template("cancelacion", data);
    expect(m.subject).toBe("Cancelamos tu reserva en El Muro");
    expect(m.text).not.toContain("minutos");
    expect(m.html).not.toContain("<img");
  });
});
