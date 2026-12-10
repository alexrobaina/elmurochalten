// Panel texts (Spanish only, AD-8) that depend on a result: errors, short dates and day names.
// Taken verbatim from EXPERIENCE.md. Nothing server-side: client components use it.
import type { ActionErrorCode } from "@/app/(panel)/panel/actions";
import type { PanelErrorDetail } from "@/features/bookings/table-choice";
import { shortTime, tablesText } from "@/features/bookings/board";
import { formatDate, addDays } from "@/lib/dates";

export { LOCALE_NAME, LOCALE_OPTION, LOCALE_TAG } from "./locale-names";

export const ERROR_BANNER = "No pudimos guardar. Probá de nuevo.";
/** A text in a newer language whose spreadsheet column doesn't exist yet (`sheet_missing` on a save, AD-9). */
export const LOCALE_NOT_MIGRATED = "Falta migrar la planilla para ese idioma: avisale a Lenga.";
export const SESSION_BANNER = "Se cerró la sesión. Entrá de nuevo: el último cambio no se guardó.";
export const DAY_CLOSED = "Ese día está cerrado a esa hora. Abrilo en Semana para cargar la reserva.";

const capitalize = (s: string) => s.charAt(0).toUpperCase() + s.slice(1);

/** "Viernes 27 de noviembre". */
export const longDate = (date: string) => capitalize(formatDate(date, "es-AR", { weekday: "long", day: "numeric", month: "long" }).replace(",", ""));
/** "viernes 27 de noviembre". */
export const longDateLowercase = (date: string) => formatDate(date, "es-AR", { weekday: "long", day: "numeric", month: "long" }).replace(",", "");
/** "hoy", "mañana", "ayer" or "sáb 28/11". */
export function relativeDay(date: string, today: string): string {
  if (date === today) return "hoy";
  if (date === addDays(today, 1)) return "mañana";
  if (date === addDays(today, -1)) return "ayer";
  const [, m, d] = date.split("-").map(Number);
  return `${formatDate(date, "es-AR", { weekday: "short" }).replace(".", "")} ${d}/${m}`;
}

const tablePhrase = (table?: string) => (table ? tablesText({ tableId: table }).replace(/^m/, "M") : "La mesa");

const FIELD: Record<string, string> = {
  date: "día",
  time: "hora",
  partySize: "personas",
  name: "nombre",
  phone: "teléfono",
  email: "mail",
  note: "nota",
  table: "mesa",
  from: "desde",
  to: "hasta",
  times: "horas",
};
export const fieldName = (c: string) => FIELD[c] ?? c;

/** "Revisá 2 datos: teléfono y mail." */
export function fieldsSummary(fields: string[]): string {
  const n = fields.map(fieldName);
  if (n.length === 1) return `Revisá el dato: ${n[0]}.`;
  return `Revisá ${n.length} datos: ${n.slice(0, -1).join(", ")} y ${n[n.length - 1]}.`;
}

/**
 * An action's error, in words. `context` changes the "no table" sentence: in New you pick tables and force;
 * in Edit you pick another table; on undo, "No pudimos deshacer…".
 */
export function errorText(error: ActionErrorCode, d: PanelErrorDetail = {}, context: "new" | "edit" | "undo" | "other" = "other"): string {
  const time = d.time ? shortTime(d.time) : "esa hora";
  switch (error) {
    case "no_availability":
    case "large_group":
      if (context === "undo") return `No pudimos deshacer: ${tablePhrase(d.table).toLowerCase()} ya está ocupada. Elegí otra.`;
      if (context === "new") return `No hay mesa libre para ${d.partySize ?? ""} a las ${time}. Elegí mesas y forzá.`;
      return `No hay mesa para ${d.partySize ?? ""} a las ${time}. Elegí otra mesa o forzá.`;
    case "table_taken":
      if (d.reason === "several") return "Para juntar mesas, tocá Forzar: la reserva queda forzada.";
      if (d.reason === "capacity") return `${tablePhrase(d.table)} no es para ${d.partySize}. Elegí otra o forzá.`;
      return `${tablePhrase(d.table)} está ocupada a las ${time}. Elegí otra o forzá.`;
    case "day_closed":
      return DAY_CLOSED;
    case "invalid_data":
      return d.fields?.length ? fieldsSummary(d.fields) : "Revisá los datos.";
    case "not_found":
      return "No encontramos esa reserva. Tocá Actualizar datos en Avisos.";
    case "invalid_transition":
      return "Esa reserva cambió mientras tanto. Cerrá la hoja y volvé a abrirla.";
    case "outside_service":
      if (context === "edit") return "Esa reserva es de un día que ya pasó: no se edita.";
      return "Llegaron, Mesa liberada y No vino son solo para reservas de hoy o de ayer.";
    case "no_arrival":
      return "Primero marcá Llegaron.";
    case "session_expired":
      return SESSION_BANNER;
    default:
      return ERROR_BANNER;
  }
}
