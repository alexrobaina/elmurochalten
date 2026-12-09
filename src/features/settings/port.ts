// Writes to Horarios, Mesas and Config from the panel's Ajustes screen (AD-21, part 3b).
import type { Schedule } from "@/features/bookings/contract";
import type { Table } from "@/features/bookings/types";
import type { ConfigRow } from "@/features/config/types";
import type { Result } from "@/lib/result";

/** A Horarios row's identity: day of the week (1 = Monday) and time (HH:mm). */
export type ScheduleKey = { weekday: number; time: string };

/** Cells by column name (the adapter orders them by the real header, AD-14). */
export type SettingsCells = Record<string, string | number | boolean>;

/**
 * The uncached read the editor decides with: the parsed rows, plus every `id` written in Mesas and every day + time
 * ("6|20:00") written in Horarios, rows the parser skips included (a new one can't repeat them).
 */
export type SettingsRead = { schedules: Schedule[]; tables: Table[]; tableIds: string[]; scheduleKeys: string[]; config: ConfigRow[] };

/**
 * Is there still time to write within the lock's budget? The editor passes it; the adapter asks it again after any
 * extra read (locating rows someone moved) and gives up with `service_unavailable` if not.
 */
export type StillTime = () => boolean;

type Unavailable = "service_unavailable";

/**
 * Only the settings editor (features/settings/editor.ts) calls it, under the `reservas` lock (availability reads these
 * tabs uncached inside it, AD-3) and after `readForWrite` in the same operation. Rows are found by identity with that
 * read and re-read just before writing; columns by header; only the given cells; RAW, free text through safeCell
 * (AD-13, AD-14).
 */
export interface SettingsWriter {
  /** Uncached read of Horarios, Mesas and Config, in one call. */
  readForWrite(): Promise<Result<SettingsRead, Unavailable>>;
  /** Only these cells of those Horarios rows, each one found by day + time (every row with it, if typed twice). All at once. */
  updateSchedules(changes: { key: ScheduleKey; cells: SettingsCells }[], stillTime?: StillTime): Promise<Result<null, Unavailable | "not_found">>;
  /** A new Horarios row (`dia_semana`, `hora`, `activo`). */
  addSchedule(cells: SettingsCells): Promise<Result<null, Unavailable>>;
  /** Deletes every Horarios row of that day + time. Bookings are never touched. */
  deleteSchedule(key: ScheduleKey, stillTime?: StillTime): Promise<Result<null, Unavailable | "not_found">>;
  /** Only these cells of those Mesas rows, each one found by `id`. All at once. */
  updateTables(changes: { id: string; cells: SettingsCells }[], stillTime?: StillTime): Promise<Result<null, Unavailable | "not_found">>;
  /** A new Mesas row. Mesas rows are never deleted (bookings keep `mesa_id`, AD-14). */
  addTable(cells: SettingsCells): Promise<Result<null, Unavailable>>;
  /** The `valor` of those Config keys; a key with no row gets one (`clave` + `valor`). All at once. */
  upsertConfig(changes: { key: string; value: string | number }[], stillTime?: StillTime): Promise<Result<null, Unavailable>>;
}
