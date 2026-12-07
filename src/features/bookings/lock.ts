// Candado único de las escrituras de Reservas y Bloqueos (AD-3), compartido por la web (service.ts) y el panel
// (panel.ts): `lock:<entorno>:reservas`, presupuesto de 8 s y avisos después de soltar el candado (AD-6).
import { createNotices, type NoticeEvent, type NoticeTable } from "@/features/notices/service";
import type { Mailer } from "@/features/notices/port";
import type { Config } from "@/features/config/types";
import { log } from "@/lib/log";
import { cancelLink } from "./link";
import { tableIdsOf } from "./tables";
import type { Lock, BookingsRepo } from "./port";
import type { Table, Booking } from "./types";

export const LOCK_TTL_MS = 10_000;
export const BUDGET_MS = 8_000;
/** Tope de una escritura en la planilla (el adaptador de Sheets usa este timeout para escribir). */
export const WRITE_MS = 4_000;
/** Tope de la relectura de la celda `id` antes de cambiar una fila (AD-14; mismo timeout en el adaptador). */
export const REREAD_MS = 1_500;
/** Lo que cuesta cambiar celdas de una fila existente: relectura de la celda `id` + escritura. */
export const UPDATE_MS = REREAD_MS + WRITE_MS;
/** Aire entre el fin de la escritura y el vencimiento del candado. */
const MARGIN_MS = 1_000;
const LOCK_WAIT_MS = 3_000;

export type BookingDeps = {
  repo: BookingsRepo;
  lock: Lock;
  mailer: Mailer;
  /** Prefijo del candado: producción y preview usan candados distintos (AD-12). */
  environment: string;
  secret: string;
  /** Dominio del sitio, para los links de los mails. */
  base: string;
  mailPhotoUrl: (key: string) => string | undefined;
  /** Reloj de negocio (fecha y hora de la reserva). */
  now?: () => Date;
  /** Reloj del presupuesto, en ms. */
  ms?: () => number;
  budgetMs?: number;
  /** Timeout de una escritura (WRITE_MS). */
  writeMs?: number;
  lockWaitMs?: number;
};

export const lockKey = (environment: string) => `lock:${environment}:reservas`;

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

/** Corre `fn` con el candado tomado. `tomado: false`: no se obtuvo a tiempo. Lo suelta siempre (compare-and-delete). */
export async function withLock<T>(deps: BookingDeps, fn: (start: number) => Promise<T>): Promise<{ acquired: false } | { acquired: true; value: T }> {
  const clock = deps.ms ?? Date.now;
  const key = lockKey(deps.environment);
  const limit = clock() + (deps.lockWaitMs ?? LOCK_WAIT_MS);
  let token: string | null = null;
  for (let attempt = 0; ; attempt++) {
    try {
      token = await deps.lock.acquire(key, LOCK_TTL_MS);
    } catch (error) {
      log({ event: "lock_failed", error });
      throw error;
    }
    if (token || clock() >= limit) break;
    await sleep(Math.min(50 + attempt * 25, 250));
  }
  if (!token) return { acquired: false };
  try {
    return { acquired: true, value: await fn(clock()) };
  } finally {
    await deps.lock.release(key, token).catch((error) => log({ event: "lock_not_released", error }));
  }
}

/**
 * ¿Queda tiempo para escribir sin que el candado venza a mitad de la escritura? Se escribe solo si lo que
 * pasó desde que se tomó el candado, más lo que cuestan todas las escrituras y relecturas que faltan (`costMs`;
 * por defecto una escritura) y un margen, entra en el TTL, y si no se pasó el presupuesto de 8 s (AD-3).
 */
export function hasTimeToWrite(deps: BookingDeps, start: number, costMs?: number): boolean {
  const elapsed = (deps.ms ?? Date.now)() - start;
  const budget = deps.budgetMs ?? BUDGET_MS;
  const write = deps.writeMs ?? WRITE_MS;
  const cost = costMs ?? write;
  return elapsed <= budget && elapsed + cost + MARGIN_MS <= LOCK_TTL_MS;
}

const bookingTable = (r: Booking, tables: Table[]) => tables.find((m) => tableIdsOf(r).includes(m.id));

/** `{ compartida, foto }` del aviso, desde el mismo snapshot que usó la operación (AD-6). */
export const noticeTable = (r: Booking, tables: Table[]): NoticeTable => ({ shared: r.shared, photo: r.shared ? bookingTable(r, tables)?.photo : undefined });

/**
 * Avisa después de soltar el candado; si el mail falla, la reserva queda y se escribe `aviso_error` (AD-6), con
 * su propia lectura bajo el candado. Devuelve true si el mail salió.
 */
export async function notifyAndRecord(deps: BookingDeps, event: NoticeEvent, booking: Booking, table: NoticeTable, config: Config): Promise<boolean> {
  const notices = createNotices({
    mailer: deps.mailer,
    config,
    bookingLink: (r) => cancelLink(r, { secret: deps.secret, base: deps.base }),
    mailPhotoUrl: deps.mailPhotoUrl,
  });
  const r = await notices.notify(event, booking, table);
  if (r.ok) return true;
  log({ event: "notice_error", bookingId: booking.id, notice: event });
  try {
    const written = await withLock(deps, async (start) => {
      // La fila se ubica con una lectura de esta misma operación (AD-14).
      const read = await deps.repo.readForWrite();
      if (!read.ok || !read.data.bookings.some((x) => x.id === booking.id)) return read.ok ? { ok: false as const } : read;
      if (!hasTimeToWrite(deps, start, UPDATE_MS)) return { ok: false as const };
      return deps.repo.updateBooking(booking.id, { noticeError: event, updatedAt: (deps.now ?? (() => new Date()))().toISOString() });
    });
    if (!written.acquired || !written.value.ok) log({ event: "notice_error_not_written", bookingId: booking.id });
  } catch (error) {
    log({ event: "notice_error_not_written", bookingId: booking.id, error });
  }
  return false;
}
