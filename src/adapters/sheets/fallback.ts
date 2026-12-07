// "If a Sheets read fails, the last cached data is served" (AD-10).
// 1) While the cache entry is alive, Next serves it without calling Sheets (src/adapters/sheets/cached-reads.ts).
// 2) If the read fails, this instance's last good read is used.
// 3) With no previous data: the read returns null during the build (page without the menu and with a notice) and at
//    runtime the error propagates so Next keeps the last generated version of the page.
import { log } from "@/lib/log";

const last = new Map<string, unknown>();

export async function withFallback<T>(read: () => Promise<T | null>, key: string): Promise<T | null> {
  try {
    const value = await read();
    if (value === null) return (last.get(key) as T | undefined) ?? null;
    last.set(key, value);
    return value;
  } catch (error) {
    log({ event: "sheets_read_failed", key, error });
    if (last.has(key)) return last.get(key) as T;
    throw error;
  }
}

export function forgetFallbacks() {
  last.clear();
}

/** Flag set by next.config.ts during `next build`. */
export const isBuildPhase = () => process.env.EL_MURO_FASE_BUILD === "1" || process.env.NEXT_PHASE === "phase-production-build";
