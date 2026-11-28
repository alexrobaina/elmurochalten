import { describe, expect, it } from "vitest";
import { plantilla, type DatosMail } from "./plantillas";

const datos: DatosMail = {
  idioma: "es",
  nombre: "Lucía <b>",
  fecha: "2026-11-27",
  hora: "19:00",
  personas: 1,
  tolerancia: 15,
  compartida: true,
  foto: "https://elmuro.test/img/salon-600.jpg",
  linkReserva: "https://elmuro.test/reserva/X?f=y",
  linkWhatsapp: "https://wa.me/549?text=x",
  linkMapa: "https://maps.example/x",
};

describe("plantillas de mail (AD-6)", () => {
  it("confirmación: día, hora, personas, tolerancia, compartida con foto, link de cancelación y WhatsApp", () => {
    const m = plantilla("confirmacion", datos);
    expect(m.asunto).toBe("Tu mesa en El Muro: viernes 27 de noviembre, 19:00");
    for (const parte of ["viernes 27 de noviembre a las 19:00", "1 persona", "Te guardamos la mesa 15 minutos", "mesa compartida", datos.linkReserva, datos.linkWhatsapp, "El Muro"])
      expect(m.texto).toContain(parte);
    expect(m.html).toContain(`src="${datos.foto}"`);
    expect(m.html).toContain("Lucía &lt;b&gt;");
    expect(m.html).not.toContain("<b>");
  });

  it("en inglés y en francés, con vous", () => {
    expect(plantilla("confirmacion", { ...datos, idioma: "en", compartida: false }).texto).toContain("We hold your table for 15 minutes");
    const fr = plantilla("confirmacion", { ...datos, idioma: "fr", personas: 2 });
    expect(fr.texto).toContain("Nous vous attendons le vendredi 27 novembre à 19:00. Table pour 2 personnes.");
    expect(fr.texto).toContain("Annuler la réservation");
  });

  it("cancelación: sin tolerancia ni foto", () => {
    const m = plantilla("cancelacion", datos);
    expect(m.asunto).toBe("Cancelamos tu reserva en El Muro");
    expect(m.texto).not.toContain("minutos");
    expect(m.html).not.toContain("<img");
  });
});
