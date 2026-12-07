// "Si una lectura de Sheets falla, se sirve el último dato cacheado" (AD-10).
// 1) Mientras la entrada de caché siga viva, Next la sirve sin llamar a Sheets (src/adapters/sheets/cached-reads.ts).
// 2) Si la lectura falla, se usa la última lectura buena de esta instancia.
// 3) Sin dato previo: la lectura devuelve null en el build (página sin carta y con aviso) y en ejecución
//    el error sigue de largo para que Next conserve la última versión generada de la página.
import { log } from "@/lib/log";

const ultimos = new Map<string, unknown>();

export async function conRespaldo<T>(leer: () => Promise<T | null>, clave: string): Promise<T | null> {
  try {
    const valor = await leer();
    if (valor === null) return (ultimos.get(clave) as T | undefined) ?? null;
    ultimos.set(clave, valor);
    return valor;
  } catch (error) {
    log({ evento: "sheets_lectura_fallida", clave, error });
    if (ultimos.has(clave)) return ultimos.get(clave) as T;
    throw error;
  }
}

export function olvidarRespaldos() {
  ultimos.clear();
}

/** Marca que pone next.config.ts durante `next build`. */
export const esFaseBuild = () => process.env.EL_MURO_FASE_BUILD === "1" || process.env.NEXT_PHASE === "phase-production-build";
