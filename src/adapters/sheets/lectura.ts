// Lecturas para mostrar, con caché remota y tags (AD-10). Una sola batchGet trae las hojas que editan
// personas, así cada regeneración gasta una lectura de las 60 por minuto. Reservas y Bloqueos tienen su
// lectura propia de 60 s. Lo que decide un cupo es la lectura sin caché del repo de reservas (bajo candado).
import { cacheLife, cacheTag } from "next/cache";
import { log } from "@/lib/log";
import { TAGS } from "@/lib/tags";
import { batchGet } from "./cliente";
import type { Valores } from "./parsers";
import { esFaseBuild } from "./respaldo";

export { TAGS };

export const HOJAS_PUBLICAS = ["Secciones", "Carta", "Horarios", "Mesas", "Config"] as const;
export type HojasPublicas = Record<(typeof HOJAS_PUBLICAS)[number], Valores>;

export const HOJAS_RESERVAS = ["Reservas", "Bloqueos"] as const;
export type HojasReservas = Record<(typeof HOJAS_RESERVAS)[number], Valores>;

/** Todo lo que lee una operación de AD-3, en una sola llamada y sin caché. */
export const HOJAS_ESCRITURA = ["Reservas", "Bloqueos", "Horarios", "Mesas", "Config"] as const;


/**
 * Las hojas públicas. Si Sheets falla:
 * - en ejecución se relanza el error: la entrada anterior sigue sirviéndose y Next conserva la última
 *   versión generada de la página (el error nunca se guarda en la caché);
 * - durante el build (no hay entrada anterior) devuelve null por poco tiempo: la página sale sin carta y
 *   con aviso, y se vuelve a intentar al minuto.
 */
export async function leerHojasPublicas(): Promise<HojasPublicas | null> {
  "use cache: remote";
  cacheTag(TAGS.secciones, TAGS.carta, TAGS.horarios, TAGS.mesas, TAGS.config);
  try {
    const hojas = await batchGet(HOJAS_PUBLICAS);
    // 600 s de frescura; la entrada vieja se sigue sirviendo (y se regenera en segundo plano) hasta 30 días.
    cacheLife({ stale: 300, revalidate: 600, expire: 60 * 60 * 24 * 30 });
    return hojas;
  } catch (error) {
    if (!esFaseBuild()) throw error;
    log({ evento: "sheets_lectura_fallida_build", error });
    cacheLife({ stale: 60, revalidate: 60, expire: 600 });
    return null;
  }
}

/** Reservas y Bloqueos para mostrar (widget, página de la reserva): 60 s. Misma política de fallos. */
export async function leerHojasReservas(): Promise<HojasReservas | null> {
  "use cache: remote";
  cacheTag(TAGS.reservas, TAGS.bloqueos);
  try {
    const hojas = await batchGet(HOJAS_RESERVAS);
    cacheLife({ stale: 60, revalidate: 60, expire: 60 * 60 * 24 });
    return hojas;
  } catch (error) {
    if (!esFaseBuild()) throw error;
    log({ evento: "sheets_lectura_fallida_build", error });
    cacheLife({ stale: 60, revalidate: 60, expire: 600 });
    return null;
  }
}
