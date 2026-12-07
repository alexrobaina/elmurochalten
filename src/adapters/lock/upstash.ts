// Lock and per-IP limit in Upstash Redis (AD-3, AD-15). Redis stores only locks and counters (AD-1).
import { randomUUID } from "node:crypto";
import { Redis } from "@upstash/redis";
import type { Lock } from "@/features/bookings/port";

// Releases the lock only if it's still ours (compare-and-delete).
const RELEASE = `if redis.call("get", KEYS[1]) == ARGV[1] then return redis.call("del", KEYS[1]) else return 0 end`;
// Adds an attempt and, if it's the first in the window, sets its expiry: in a single step, so the counter
// is never left without EXPIRE.
const COUNT = `local n = redis.call("incr", KEYS[1]) if n == 1 then redis.call("expire", KEYS[1], ARGV[1]) end return n`;

export function upstashLock(url: string, token: string): Lock {
  const redis = new Redis({ url, token, retry: { retries: 1 } });
  return {
    async acquire(key, ms) {
      const t = randomUUID();
      const r = await redis.set(key, t, { nx: true, px: ms });
      return r === "OK" ? t : null;
    },
    async release(key, t) {
      await redis.eval(RELEASE, [key], [t]);
    },
    async count(key, windowSec) {
      return Number(await redis.eval(COUNT, [key], [windowSec]));
    },
  };
}
