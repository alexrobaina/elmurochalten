// Lecturas para mostrar, con caché remota y tags (AD-10). Una sola batchGet trae las hojas que editan
// personas, así cada regeneración gasta una lectura de las 60 por minuto. Reservas y Bloqueos tienen su
// lectura propia de 60 s. Lo que decide un cupo es la lectura sin caché del repo de reservas (bajo candado).
import { cacheLife, cacheTag } from "next/cache";
import { log } from "@/lib/log";
import { TAGS } from "@/lib/tags";
import { batchGet } from "./client";
import type { SheetValues } from "./parsers";
import { isBuildPhase } from "./fallback";

export { TAGS };

export const PUBLIC_SHEETS = ["Secciones", "Carta", "Horarios", "Mesas", "Config"] as const;
export type PublicSheets = Record<(typeof PUBLIC_SHEETS)[number], SheetValues>;

export const BOOKING_SHEETS = ["Reservas", "Bloqueos"] as const;
export type BookingSheets = Record<(typeof BOOKING_SHEETS)[number], SheetValues>;

/** Todo lo que lee una operación de AD-3, en una sola llamada y sin caché. */
export const WRITE_SHEETS = ["Reservas", "Bloqueos", "Horarios", "Mesas", "Config"] as const;


/**
 * Las hojas públicas. Si Sheets falla:
 * - en ejecución se relanza el error: la entrada anterior sigue sirviéndose y Next conserva la última
 *   versión generada de la página (el error nunca se guarda en la caché);
 * - durante el build (no hay entrada anterior) devuelve null por poco tiempo: la página sale sin carta y
 *   con aviso, y se vuelve a intentar al minuto.
 */
export async function readPublicSheets(): Promise<PublicSheets | null> {
  "use cache: remote";
  cacheTag(TAGS.sections, TAGS.menu, TAGS.schedules, TAGS.tables, TAGS.config);
  try {
    const sheets = await batchGet(PUBLIC_SHEETS);
    // 600 s de frescura; la entrada vieja se sigue sirviendo (y se regenera en segundo plano) hasta 30 días.
    cacheLife({ stale: 300, revalidate: 600, expire: 60 * 60 * 24 * 30 });
    return sheets;
  } catch (error) {
    if (!isBuildPhase()) throw error;
    log({ event: "sheets_lectura_fallida_build", error });
    cacheLife({ stale: 60, revalidate: 60, expire: 600 });
    return null;
  }
}

/** Reservas y Bloqueos para mostrar (widget, página de la reserva): 60 s. Misma política de fallos. */
export async function readBookingSheets(): Promise<BookingSheets | null> {
  "use cache: remote";
  cacheTag(TAGS.bookings, TAGS.closures);
  try {
    const sheets = await batchGet(BOOKING_SHEETS);
    cacheLife({ stale: 60, revalidate: 60, expire: 60 * 60 * 24 });
    return sheets;
  } catch (error) {
    if (!isBuildPhase()) throw error;
    log({ event: "sheets_lectura_fallida_build", error });
    cacheLife({ stale: 60, revalidate: 60, expire: 600 });
    return null;
  }
}
