// Filas de Mesas, Reservas y Bloqueos ya parseadas (AD-4, AD-5, AD-19). Sin E/S.
// Las arma el parser de src/adapters/sheets/parsers.ts; los nombres siguen a las columnas, en camelCase.
import type { Locale } from "@/lib/i18n";
import type { Config } from "@/features/config/types";
import type { Schedule } from "./contract";

/** Hoja Mesas: el cupo son las filas con `activo` TRUE (AD-4). La editan personas. */
export type Table = {
  /** Texto escrito por personas ("1", "7"), único y sin reutilizar. Nunca llega al sitio público. */
  id: string;
  name: string;
  order: number;
  minPartySize: number;
  maxPartySize: number;
  shared: boolean;
  web: boolean;
  active: boolean;
  /** Clave del manifiesto de fotos; obligatoria si es compartida. */
  photo?: string;
};

export const BOOKING_STATUSES = ["confirmada", "cancelada", "no_vino"] as const;
export type BookingStatus = (typeof BOOKING_STATUSES)[number];

export const SOURCES = ["web", "panel"] as const;
export type BookingSource = (typeof SOURCES)[number];

/** Hoja Reservas: solo la escribe la app (AD-2). */
export type Booking = {
  /** ULID: en la web es la `clave` del formulario. */
  id: string;
  date: string;
  time: string;
  partySize: number;
  name: string;
  /** E.164. */
  phone: string;
  email: string;
  locale: Locale;
  note?: string;
  /** Ids de Mesas separados por coma (varias solo con `forzada`, desde el panel). */
  tableId: string;
  shared: boolean;
  forced: boolean;
  /** ISO UTC. */
  arrivedAt?: string;
  /** ISO UTC. */
  releasedAt?: string;
  status: BookingStatus;
  source: BookingSource;
  reminderSentAt?: string;
  noticeError?: string;
  createdAt: string;
  updatedAt: string;
};

export const CLOSURE_STATUSES = ["activo", "anulado"] as const;

/** Hoja Bloqueos: rango de fechas; sin horas = días enteros (AD-19). */
export type Closure = {
  id: string;
  from: string;
  to: string;
  fromTime?: string;
  toTime?: string;
  reason?: string;
  status: (typeof CLOSURE_STATUSES)[number];
  createdBy?: string;
  createdAt?: string;
};

/** Una fila inválida de cualquier hoja ("Filas con problemas" del panel, AD-13). `fila` 1 = encabezado. */
export type RowProblem = { sheet: string; row: number; error: string };

/** Lo que decide un cupo: las filas de una misma lectura (AD-3). */
export type Snapshot = { tables: Table[]; bookings: Booking[]; closures: Closure[] };

/** Lectura sin caché dentro del candado: Reservas, Bloqueos, Horarios, Mesas y Config. */
export type FullSnapshot = Snapshot & { schedules: Schedule[]; config: Config };

export type Channel = "web" | "panel";
