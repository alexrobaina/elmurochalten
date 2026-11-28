// Canal mail de DATA_SOURCE=local y tests: el mail sale al log de la terminal, nunca a un cliente.
import type { Mailer } from "@/features/avisos/puerto";
import { ok } from "@/lib/resultado";

export function mailerLog(escribir: (s: string) => void = (s) => (process.env.VITEST ? undefined : console.info(s))): Mailer {
  return {
    async enviar(m) {
      escribir(`\n── mail (local, no se envía) ──\nPara: ${m.para}\nResponder a: ${m.responderA ?? "—"}\nAsunto: ${m.asunto}\n\n${m.texto}\n──────────────\n`);
      return ok(null);
    },
  };
}
