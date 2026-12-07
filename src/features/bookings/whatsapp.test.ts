import { describe, expect, it } from "vitest";
import { bookingWhatsappLink, bookingMessage } from "./whatsapp";
import { normalizePhone, validateBookingInput } from "./validation";

const booking = { date: "2026-11-27", time: "20:30", partySize: 3, name: "Lucía" };

describe("WhatsApp fallback", () => {
  it("the message carries day, time, party size and name in the locale", () => {
    const es = bookingMessage(booking, "es");
    expect(es).toContain("viernes, 27 de noviembre");
    expect(es).toContain("20:30");
    expect(es).toContain("Personas: 3\n");
    expect(es).not.toMatch(/3 personas/);
    expect(bookingMessage(booking, "en")).toContain("Guests: 3\n");
    expect(bookingMessage(booking, "fr")).toContain("Personnes : 3\n");
    expect(es).toContain("Lucía");
    expect(bookingMessage(booking, "fr")).toContain("vendredi 27 novembre");
    expect(bookingMessage({ ...booking, partySize: 1, note: "sin TACC" }, "en")).toMatch(/Guests: 1\n.*\nSpecial request: sin TACC$/s);
  });

  it("wa.me link with the Config number, or without a number if missing", () => {
    expect(bookingWhatsappLink("5492962000000", booking, "es")).toMatch(/^https:\/\/wa\.me\/5492962000000\?text=Hola%20El%20Muro/);
    expect(bookingWhatsappLink("", booking, "es")).toMatch(/^https:\/\/wa\.me\/\?text=/);
  });
});

describe("input validation (AD-15)", () => {
  const base = {
    requestId: "01JDQ8Z6V3X9K2M4N5P6Q7R8S9",
    date: "2026-11-27",
    time: "20:30",
    partySize: "2",
    name: " Lucía ",
    phone: "2966 15-123456",
    email: "lucia@example.com",
    locale: "es",
  };

  it("normalizes the phone to E.164 with AR by default", () => {
    expect(normalizePhone("+54 9 11 2345-6789")).toBe("+5491123456789");
    expect(normalizePhone("abc")).toBeNull();
  });

  it("accepts valid input and normalizes it", () => {
    const r = validateBookingInput(base);
    expect(r.ok).toBe(true);
    if (r.ok) expect(r.data).toMatchObject({ name: "Lucía", partySize: 2 });
    if (r.ok) expect(r.data.phone).toMatch(/^\+54/);
  });

  it("flags the invalid fields", () => {
    const r = validateBookingInput({ ...base, email: "no", date: "2026-02-30", requestId: "x" });
    expect(r).toEqual({ ok: false, fields: expect.arrayContaining(["email", "date", "requestId"]) });
  });
});
