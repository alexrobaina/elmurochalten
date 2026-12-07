// Mocked Resend: in preview the email goes to MAIL_REDIRECT and the subject masks the recipient (AD-12).
import { beforeEach, describe, expect, it, vi } from "vitest";

const send = vi.hoisted(() => vi.fn());
vi.mock("resend", () => ({
  Resend: class {
    emails = { send };
  },
}));

const { mailerResend } = await import("./resend");
const mail = { to: "camille@example.com", replyTo: "hola@elmuro.test", subject: "Votre table à El Muro", html: "<p>x</p>", text: "x", locale: "fr" as const };

beforeEach(() => send.mockReset().mockResolvedValue({ data: { id: "1" }, error: null }));

describe("Resend mailer", () => {
  it("with redirection (preview): goes to MAIL_REDIRECT and the subject doesn't show the customer's email", async () => {
    const m = mailerResend({ apiKey: "re_x", from: "El Muro <reservas@elmuro.test>", redirectTo: "lenga@example.com" });
    expect(await m.send(mail)).toEqual({ ok: true, data: null });
    const p = send.mock.calls[0][0];
    expect(p.to).toEqual(["lenga@example.com"]);
    expect(p.subject).toBe("[preview → c…@example.com] Votre table à El Muro");
    expect(JSON.stringify(p)).not.toContain("camille@");
    expect(p.replyTo).toBe("hola@elmuro.test");
  });

  it("without redirection (production): to the customer, with the subject as is", async () => {
    await mailerResend({ apiKey: "re_x", from: "El Muro <reservas@elmuro.test>" }).send(mail);
    expect(send.mock.calls[0][0]).toMatchObject({ to: ["camille@example.com"], subject: "Votre table à El Muro" });
  });

  it("if Resend returns an error or throws, mail_failed", async () => {
    send.mockResolvedValueOnce({ data: null, error: { name: "validation_error" } });
    const m = mailerResend({ apiKey: "re_x", from: "El Muro <r@e.test>" });
    expect(await m.send(mail)).toEqual({ ok: false, error: "mail_failed" });
    send.mockRejectedValueOnce(new Error("network"));
    expect(await m.send(mail)).toEqual({ ok: false, error: "mail_failed" });
  });
});
