// Canal mail con Resend (AD-6). En preview todo va a MAIL_REDIRECT (Lenga), nunca al cliente (AD-12).
import { Resend } from "resend";
import type { Mailer } from "@/features/avisos/puerto";
import { log } from "@/lib/log";
import { falla, ok } from "@/lib/resultado";

export function mailerResend({ apiKey, from, redirigirA }: { apiKey: string; from: string; redirigirA?: string }): Mailer {
  const resend = new Resend(apiKey);
  return {
    async enviar(m) {
      try {
        const para = redirigirA ?? m.para;
        const { error } = await resend.emails.send({
          from,
          to: [para],
          replyTo: m.responderA,
          subject: redirigirA ? `[preview → ${m.para.replace(/^(.).*@/, "$1…@")}] ${m.asunto}` : m.asunto,
          html: m.html,
          text: m.texto,
        });
        if (error) {
          log({ evento: "mail_fallido", error: error.name });
          return falla("mail_fallido");
        }
        return ok(null);
      } catch (error) {
        log({ evento: "mail_fallido", error });
        return falla("mail_fallido");
      }
    },
  };
}
