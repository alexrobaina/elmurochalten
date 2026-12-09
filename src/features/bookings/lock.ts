// Single lock for Reservas and Bloqueos writes (AD-3), shared by the web (service.ts) and the panel
// (panel.ts): `lock:<env>:reservas`, 8 s budget and notices after releasing the lock (AD-6).
// The menu and texts editors (features/menu/editor.ts, features/texts/editor.ts, AD-21) reuse withLock and the
// budgets with their own locks, `lock:<env>:carta` and `lock:<env>:textos`. The settings editor
// (features/settings/editor.ts: Horarios, Mesas and Config) takes this same `reservas` lock: availability reads those
// tabs uncached inside it, so a booking is never decided halfway through a change.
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
/** Cap on a spreadsheet write (the Sheets adapter uses this timeout for writes). */
export const WRITE_MS = 4_000;
/** Cap on rereading the `id` cell before changing a row (AD-14; same timeout in the adapter). */
export const REREAD_MS = 1_500;
/** Cost of changing cells of an existing row: reread of the `id` cell + write. */
export const UPDATE_MS = REREAD_MS + WRITE_MS;
/** Slack between the end of the write and the lock expiring. */
const MARGIN_MS = 1_000;
const LOCK_WAIT_MS = 3_000;

/** What withLock and hasTimeToWrite need: the lock, its prefix and the clocks. */
export type LockDeps = {
  lock: Lock;
  /** Lock prefix: production and preview use different locks (AD-12). */
  environment: string;
  /** Budget clock, in ms. */
  ms?: () => number;
  budgetMs?: number;
  /** Timeout for one write (WRITE_MS). */
  writeMs?: number;
  lockWaitMs?: number;
};

export type BookingDeps = LockDeps & {
  repo: BookingsRepo;
  mailer: Mailer;
  secret: string;
  /** Site domain, for links in the mails. */
  base: string;
  mailPhotoUrl: (key: string) => string | undefined;
  /** Business clock (booking date and time). */
  now?: () => Date;
};

/** Lock names: one for Reservas and Bloqueos (AD-3), one for Secciones and Carta and one for Textos (AD-21). */
export type LockName = "reservas" | "carta" | "textos";

export const lockKey = (environment: string, name: LockName = "reservas") => `lock:${environment}:${name}`;

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

/**
 * Runs `fn` holding the lock (`reservas` by default). `acquired: false`: not obtained in time. Always releases it
 * (compare-and-delete).
 */
export async function withLock<T>(
  deps: LockDeps,
  fn: (start: number) => Promise<T>,
  name: LockName = "reservas",
): Promise<{ acquired: false } | { acquired: true; value: T }> {
  const clock = deps.ms ?? Date.now;
  const key = lockKey(deps.environment, name);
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
 * Is there time to write without the lock expiring mid-write? It writes only if the time elapsed since
 * the lock was taken, plus the cost of all remaining writes and rereads (`costMs`; one write by
 * default) and a margin, fits in the TTL, and the 8 s budget has not been exceeded (AD-3).
 */
export function hasTimeToWrite(deps: LockDeps, start: number, costMs?: number): boolean {
  const elapsed = (deps.ms ?? Date.now)() - start;
  const budget = deps.budgetMs ?? BUDGET_MS;
  const write = deps.writeMs ?? WRITE_MS;
  const cost = costMs ?? write;
  return elapsed <= budget && elapsed + cost + MARGIN_MS <= LOCK_TTL_MS;
}

const bookingTable = (r: Booking, tables: Table[]) => tables.find((m) => tableIdsOf(r).includes(m.id));

/** The notice's `{ shared, photo }`, from the same snapshot the operation used (AD-6). */
export const noticeTable = (r: Booking, tables: Table[]): NoticeTable => ({ shared: r.shared, photo: r.shared ? bookingTable(r, tables)?.photo : undefined });

/**
 * Notifies after releasing the lock; if the mail fails, the booking stays and `aviso_error` is written (AD-6), with
 * its own read under the lock. Returns true if the mail went out.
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
      // The row is located with a read from this same operation (AD-14).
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
