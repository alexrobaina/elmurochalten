// Canal mail de DATA_SOURCE=local y tests: el mail sale al log de la terminal, nunca a un cliente.
import type { Mailer } from "@/features/notices/port";
import { ok } from "@/lib/result";

export function mailerLog(write: (s: string) => void = (s) => (process.env.VITEST ? undefined : console.info(s))): Mailer {
  return {
    async send(m) {
      write(`\n── mail (local, no se envía) ──\nPara: ${m.to}\nResponder a: ${m.replyTo ?? "—"}\nAsunto: ${m.subject}\n\n${m.text}\n──────────────\n`);
      return ok(null);
    },
  };
}
