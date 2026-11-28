// Candado y límite por IP en Upstash Redis (AD-3, AD-15). Redis guarda solo candados y contadores (AD-1).
import { randomUUID } from "node:crypto";
import { Redis } from "@upstash/redis";
import type { Candado } from "@/features/reservas/puerto";

// Suelta el candado solo si sigue siendo nuestro (compare-and-delete).
const SOLTAR = `if redis.call("get", KEYS[1]) == ARGV[1] then return redis.call("del", KEYS[1]) else return 0 end`;
// Suma un intento y, si es el primero de la ventana, le pone vencimiento: en un solo paso, para que el contador
// nunca quede sin EXPIRE.
const CONTAR = `local n = redis.call("incr", KEYS[1]) if n == 1 then redis.call("expire", KEYS[1], ARGV[1]) end return n`;

export function candadoUpstash(url: string, token: string): Candado {
  const redis = new Redis({ url, token, retry: { retries: 1 } });
  return {
    async tomar(clave, ms) {
      const t = randomUUID();
      const r = await redis.set(clave, t, { nx: true, px: ms });
      return r === "OK" ? t : null;
    },
    async soltar(clave, t) {
      await redis.eval(SOLTAR, [clave], [t]);
    },
    async contar(clave, ventanaSeg) {
      return Number(await redis.eval(CONTAR, [clave], [ventanaSeg]));
    },
  };
}
