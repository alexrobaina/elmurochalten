// Mail channel for DATA_SOURCE=local and tests: the email goes to the terminal log, never to a customer.
import type { Mailer } from "@/features/notices/port";
import { ok } from "@/lib/result";

export function mailerLog(write: (s: string) => void = (s) => (process.env.VITEST ? undefined : console.info(s))): Mailer {
  return {
    async send(m) {
      write(`\n── mail (local, not sent) ──\nTo: ${m.to}\nReply-To: ${m.replyTo ?? "—"}\nSubject: ${m.subject}\n\n${m.text}\n──────────────\n`);
      return ok(null);
    },
  };
}
