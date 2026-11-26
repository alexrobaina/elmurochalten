// Lecturas para mostrar, con caché remota y tags (AD-10). Una sola batchGet trae las cuatro hojas
// que editan personas, así cada regeneración gasta una lectura de las 60 por minuto.
import { cacheLife, cacheTag } from "next/cache";
import { log } from "@/lib/log";
import { batchGet } from "./cliente";
import type { Valores } from "./parsers";
import { esFaseBuild } from "./respaldo";

export const HOJAS_PUBLICAS = ["Secciones", "Carta", "Horarios", "Config"] as const;
export type HojasPublicas = Record<(typeof HOJAS_PUBLICAS)[number], Valores>;

export const TAGS = {
  secciones: "hoja:secciones",
  carta: "hoja:carta",
  horarios: "hoja:horarios",
  config: "hoja:config",
  bloqueos: "hoja:bloqueos",
  reservas: "hoja:reservas",
} as const;

/**
 * Las cuatro hojas públicas. Si Sheets falla:
 * - en ejecución se relanza el error: la entrada anterior sigue sirviéndose y Next conserva la última
 *   versión generada de la página (el error nunca se guarda en la caché);
 * - durante el build (no hay entrada anterior) devuelve null por poco tiempo: la página sale sin carta y
 *   con aviso, y se vuelve a intentar al minuto.
 */
export async function leerHojasPublicas(): Promise<HojasPublicas | null> {
  "use cache: remote";
  cacheTag(TAGS.secciones, TAGS.carta, TAGS.horarios, TAGS.config);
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
