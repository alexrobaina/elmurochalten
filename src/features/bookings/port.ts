import type { ConfigRow } from "@/features/config/types";
import type { Result } from "@/lib/result";
import type { Schedule } from "./contract";
import type { Closure, RowProblem, Booking, Snapshot } from "./types";

type Unavailable = "servicio_no_disponible";

export interface SchedulesRepo {
  readSchedules(): Promise<Result<Schedule[], Unavailable>>;
}

/** Lo que se lee sin caché dentro del candado (AD-3). Config llega en filas: la arma features/config. */
export type FullRead = Snapshot & { schedules: Schedule[]; config: ConfigRow[]; problems: RowProblem[] };

/** Lectura para mostrar (AD-10), con las filas inválidas de todas las hojas para "Filas con problemas". */
export type SnapshotPanel = Snapshot & { problems: RowProblem[] };

/**
 * Columnas de Reservas que el servicio puede cambiar (AD-14: solo las celdas que cambian). Vaciar una marca
 * (`arrivedAt`, `releasedAt`, `reminderSentAt`, `noticeError`, `nota`) es mandarla como `""`.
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
 * Escritura en Bloqueos en una sola operación (AD-19): agrega filas nuevas y anula otras por id. En Sheets es un
 * único `batchUpdate`, así abrir un día dentro de un rango nunca deja el rango anulado sin sus tramos.
 */
export type ClosureChanges = { add?: Closure[]; revoke?: string[] };

export interface BookingsRepo {
  /** Para mostrar: Mesas (600 s), Reservas y Bloqueos (60 s), con caché (AD-10), y las filas con problemas. */
  readSnapshot(): Promise<Result<SnapshotPanel, Unavailable>>;
  /** Para decidir: lectura sin caché de Reservas, Bloqueos, Horarios, Mesas y Config. Solo bajo el candado. */
  readForWrite(): Promise<Result<FullRead, Unavailable>>;
  /** Agrega una fila a Reservas. Solo bajo el candado. */
  addBooking(r: Booking): Promise<Result<null, Unavailable>>;
  /** Cambia celdas de la fila con ese id (relee la celda `id` antes). Solo bajo el candado, después de readForWrite. */
  updateBooking(id: string, changes: BookingChanges): Promise<Result<null, Unavailable>>;
  /** Agrega una fila a Bloqueos. Solo bajo el candado. */
  addClosure(b: Closure): Promise<Result<null, Unavailable>>;
  /** Cambia el estado de un bloqueo (relee la celda `id` antes). Solo bajo el candado, después de readForWrite. */
  updateClosure(id: string, changes: Pick<Closure, "status">): Promise<Result<null, Unavailable>>;
  /** Agrega y anula bloqueos en una sola escritura. Solo bajo el candado, después de readForWrite. */
  writeClosures(changes: ClosureChanges): Promise<Result<null, Unavailable>>;
}

/** Candado único `lock:<entorno>:reservas` (AD-3): SET NX PX con token, se suelta con compare-and-delete. */
export interface Lock {
  /** Devuelve el token si lo tomó, null si está ocupado. */
  acquire(key: string, ms: number): Promise<string | null>;
  release(key: string, token: string): Promise<void>;
  /** Suma un intento en la ventana y devuelve cuántos van (límite por IP de AD-15). */
  count(key: string, windowSec: number): Promise<number>;
}
