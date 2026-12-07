// Mail channel with Resend (AD-6). In preview everything goes to MAIL_REDIRECT (Lenga), never to the customer (AD-12).
import { Resend } from "resend";
import type { Mailer } from "@/features/notices/port";
import { log } from "@/lib/log";
import { fail, ok } from "@/lib/result";

export function mailerResend({ apiKey, from, redirectTo }: { apiKey: string; from: string; redirectTo?: string }): Mailer {
  const resend = new Resend(apiKey);
  return {
    async send(m) {
      try {
        const to = redirectTo ?? m.to;
        const { error } = await resend.emails.send({
          from,
          to: [to],
          replyTo: m.replyTo,
          subject: redirectTo ? `[preview → ${m.to.replace(/^(.).*@/, "$1…@")}] ${m.subject}` : m.subject,
          html: m.html,
          text: m.text,
        });
        if (error) {
          log({ event: "mail_failed", error: error.name });
          return fail("mail_failed");
        }
        return ok(null);
      } catch (error) {
        log({ event: "mail_failed", error });
        return fail("mail_failed");
      }
    },
  };
}
