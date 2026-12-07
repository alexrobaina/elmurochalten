// Parsed rows of Mesas, Reservas and Bloqueos (AD-4, AD-5, AD-19). No I/O.
// Built by the parser in src/adapters/sheets/parsers.ts; names follow the columns, in camelCase.
import type { Locale } from "@/lib/i18n";
import type { Config } from "@/features/config/types";
import type { Schedule } from "./contract";

/** Mesas sheet: availability is the rows with `activo` TRUE (AD-4). People edit it. */
export type Table = {
  /** Text typed by people ("1", "7"), unique and never reused. Never reaches the public site. */
  id: string;
  name: string;
  order: number;
  minPartySize: number;
  maxPartySize: number;
  shared: boolean;
  web: boolean;
  active: boolean;
  /** Photo manifest key; required if shared. */
  photo?: string;
};

export const BOOKING_STATUSES = ["confirmada", "cancelada", "no_vino"] as const;
export type BookingStatus = (typeof BOOKING_STATUSES)[number];

export const SOURCES = ["web", "panel"] as const;
export type BookingSource = (typeof SOURCES)[number];

/** Reservas sheet: only the app writes it (AD-2). */
export type Booking = {
  /** ULID: on the web it is the form's `requestId`. */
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
  /** Comma-separated Mesas ids (several only when `forced`, from the panel). */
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

/** Bloqueos sheet: date range; no times = whole days (AD-19). */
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

/** An invalid row from any sheet (the panel's "Filas con problemas", AD-13). `row` 1 = header. */
export type RowProblem = { sheet: string; row: number; error: string };

/** What decides availability: the rows of a single read (AD-3). */
export type Snapshot = { tables: Table[]; bookings: Booking[]; closures: Closure[] };

/** Uncached read inside the lock: Reservas, Bloqueos, Horarios, Mesas and Config. */
export type FullSnapshot = Snapshot & { schedules: Schedule[]; config: Config };

export type Channel = "web" | "panel";
