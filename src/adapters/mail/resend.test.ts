// Resend simulado: en preview el mail va a MAIL_REDIRECT y el asunto enmascara al destinatario (AD-12).
import { beforeEach, describe, expect, it, vi } from "vitest";

const send = vi.hoisted(() => vi.fn());
vi.mock("resend", () => ({
  Resend: class {
    emails = { send };
  },
}));

const { mailerResend } = await import("./resend");
const mail = { para: "camille@example.com", responderA: "hola@elmuro.test", asunto: "Votre table à El Muro", html: "<p>x</p>", texto: "x", idioma: "fr" as const };

beforeEach(() => send.mockReset().mockResolvedValue({ data: { id: "1" }, error: null }));

describe("mailer de Resend", () => {
  it("con redirección (preview): va a MAIL_REDIRECT y el asunto no muestra el mail del cliente", async () => {
    const m = mailerResend({ apiKey: "re_x", from: "El Muro <reservas@elmuro.test>", redirigirA: "lenga@example.com" });
    expect(await m.enviar(mail)).toEqual({ ok: true, data: null });
    const p = send.mock.calls[0][0];
    expect(p.to).toEqual(["lenga@example.com"]);
    expect(p.subject).toBe("[preview → c…@example.com] Votre table à El Muro");
    expect(JSON.stringify(p)).not.toContain("camille@");
    expect(p.replyTo).toBe("hola@elmuro.test");
  });

  it("sin redirección (producción): al cliente, con el asunto tal cual", async () => {
    await mailerResend({ apiKey: "re_x", from: "El Muro <reservas@elmuro.test>" }).enviar(mail);
    expect(send.mock.calls[0][0]).toMatchObject({ to: ["camille@example.com"], subject: "Votre table à El Muro" });
  });

  it("si Resend devuelve error o tira, mail_fallido", async () => {
    send.mockResolvedValueOnce({ data: null, error: { name: "validation_error" } });
    const m = mailerResend({ apiKey: "re_x", from: "El Muro <r@e.test>" });
    expect(await m.enviar(mail)).toEqual({ ok: false, error: "mail_fallido" });
    send.mockRejectedValueOnce(new Error("red"));
    expect(await m.enviar(mail)).toEqual({ ok: false, error: "mail_fallido" });
  });
});
