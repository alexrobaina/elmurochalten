// "Si una lectura de Sheets falla, se sirve el último dato cacheado" (AD-10).
// 1) Mientras la entrada de caché siga viva, Next la sirve sin llamar a Sheets (src/adapters/sheets/cached-reads.ts).
// 2) Si la lectura falla, se usa la última lectura buena de esta instancia.
// 3) Sin dato previo: la lectura devuelve null en el build (página sin carta y con aviso) y en ejecución
//    el error sigue de largo para que Next conserve la última versión generada de la página.
import { log } from "@/lib/log";

const last = new Map<string, unknown>();

export async function withFallback<T>(read: () => Promise<T | null>, key: string): Promise<T | null> {
  try {
    const value = await read();
    if (value === null) return (last.get(key) as T | undefined) ?? null;
    last.set(key, value);
    return value;
  } catch (error) {
    log({ event: "sheets_lectura_fallida", key, error });
    if (last.has(key)) return last.get(key) as T;
    throw error;
  }
}

export function forgetFallbacks() {
  last.clear();
}

/** Marca que pone next.config.ts durante `next build`. */
export const isBuildPhase = () => process.env.EL_MURO_FASE_BUILD === "1" || process.env.NEXT_PHASE === "phase-production-build";
