// Candado en memoria para DATA_SOURCE=local y tests: el mismo contrato que Upstash (SET NX PX con token,
// compare-and-delete), dentro de un solo proceso.
import { randomUUID } from "node:crypto";
import type { Candado } from "@/features/reservas/puerto";

export function candadoMemoria(reloj: () => number = Date.now): Candado {
  const candados = new Map<string, { token: string; vence: number }>();
  const contadores = new Map<string, { n: number; vence: number }>();
  return {
    async tomar(clave, ms) {
      const ahora = reloj();
      const actual = candados.get(clave);
      if (actual && actual.vence > ahora) return null;
      const token = randomUUID();
      candados.set(clave, { token, vence: ahora + ms });
      return token;
    },
    async soltar(clave, token) {
      if (candados.get(clave)?.token === token) candados.delete(clave);
    },
    async contar(clave, ventanaSeg) {
      const ahora = reloj();
      const c = contadores.get(clave);
      const n = c && c.vence > ahora ? c.n + 1 : 1;
      contadores.set(clave, { n, vence: c && c.vence > ahora ? c.vence : ahora + ventanaSeg * 1000 });
      return n;
    },
  };
}
