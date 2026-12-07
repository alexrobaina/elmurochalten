import type { ConfigRow } from "@/features/config/types";
import type { Result } from "@/lib/result";
import type { Schedule } from "./contract";
import type { Closure, RowProblem, Booking, Snapshot } from "./types";

type Unavailable = "service_unavailable";

export interface SchedulesRepo {
  readSchedules(): Promise<Result<Schedule[], Unavailable>>;
}

/** What is read uncached inside the lock (AD-3). Config arrives as rows: features/config builds it. */
export type FullRead = Snapshot & { schedules: Schedule[]; config: ConfigRow[]; problems: RowProblem[] };

/** Read for display (AD-10), with the invalid rows of every sheet for "Filas con problemas". */
export type PanelSnapshot = Snapshot & { problems: RowProblem[] };

/**
 * Reservas columns the service can change (AD-14: only the cells that change). Clearing a mark
 * (`arrivedAt`, `releasedAt`, `reminderSentAt`, `noticeError`, `note`) means sending it as `""`.
 */
export type BookingChanges = Partial<
  Pick<
    Booking,
    | "status"
    | "noticeError"
    | "updatedAt"
    | "date"
    | "time"
    | "partySize"
    | "name"
    | "phone"
    | "email"
    | "note"
    | "tableId"
    | "shared"
    | "forced"
    | "arrivedAt"
    | "releasedAt"
    | "reminderSentAt"
  >
>;

/**
 * Write to Bloqueos in a single operation (AD-19): adds new rows and revokes others by id. In Sheets it is a
 * single `batchUpdate`, so opening a day inside a range never leaves the range revoked without its pieces.
 */
export type ClosureChanges = { add?: Closure[]; revoke?: string[] };

export interface BookingsRepo {
  /** For display: Mesas (600 s), Reservas and Bloqueos (60 s), cached (AD-10), plus the problem rows. */
  readSnapshot(): Promise<Result<PanelSnapshot, Unavailable>>;
  /** For deciding: uncached read of Reservas, Bloqueos, Horarios, Mesas and Config. Only under the lock. */
  readForWrite(): Promise<Result<FullRead, Unavailable>>;
  /** Appends a row to Reservas. Only under the lock. */
  addBooking(r: Booking): Promise<Result<null, Unavailable>>;
  /** Changes cells of the row with that id (rereads the `id` cell first). Only under the lock, after readForWrite. */
  updateBooking(id: string, changes: BookingChanges): Promise<Result<null, Unavailable>>;
  /** Appends a row to Bloqueos. Only under the lock. */
  addClosure(b: Closure): Promise<Result<null, Unavailable>>;
  /** Changes a closure's status (rereads the `id` cell first). Only under the lock, after readForWrite. */
  updateClosure(id: string, changes: Pick<Closure, "status">): Promise<Result<null, Unavailable>>;
  /** Adds and revokes closures in a single write. Only under the lock, after readForWrite. */
  writeClosures(changes: ClosureChanges): Promise<Result<null, Unavailable>>;
}

/** Single lock `lock:<env>:reservas` (AD-3): SET NX PX with a token, released with compare-and-delete. */
export interface Lock {
  /** Returns the token if acquired, null if busy. */
  acquire(key: string, ms: number): Promise<string | null>;
  release(key: string, token: string): Promise<void>;
  /** Counts one attempt in the window and returns the total so far (per-IP limit from AD-15). */
  count(key: string, windowSec: number): Promise<number>;
}
