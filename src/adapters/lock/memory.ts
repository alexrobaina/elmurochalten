// Candado en memoria para DATA_SOURCE=local y tests: el mismo contrato que Upstash (SET NX PX con token,
// compare-and-delete), dentro de un solo proceso.
import { randomUUID } from "node:crypto";
import type { Lock } from "@/features/bookings/port";

export function memoryLock(clock: () => number = Date.now): Lock {
  const locks = new Map<string, { token: string; expires: number }>();
  const counters = new Map<string, { n: number; expires: number }>();
  return {
    async acquire(key, ms) {
      const now = clock();
      const current = locks.get(key);
      if (current && current.expires > now) return null;
      const token = randomUUID();
      locks.set(key, { token, expires: now + ms });
      return token;
    },
    async release(key, token) {
      if (locks.get(key)?.token === token) locks.delete(key);
    },
    async count(key, windowSec) {
      const now = clock();
      const c = counters.get(key);
      const n = c && c.expires > now ? c.n + 1 : 1;
      counters.set(key, { n, expires: c && c.expires > now ? c.expires : now + windowSec * 1000 });
      return n;
    },
  };
}
