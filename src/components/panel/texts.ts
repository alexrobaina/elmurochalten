// Textos del panel (solo español, AD-8) que dependen de un resultado: errores, fechas cortas y nombres de días.
// Los de EXPERIENCE.md, tal cual. Sin nada de servidor: lo usan los componentes cliente.
import type { ActionErrorCode } from "@/app/(panel)/panel/actions";
import type { PanelErrorDetail } from "@/features/bookings/table-choice";
import { shortTime, tablesText } from "@/features/bookings/board";
import { formatDate, addDays } from "@/lib/dates";
import type { Locale } from "@/lib/i18n";

export const LOCALE_NAME: Record<Locale, string> = { es: "español", en: "inglés", fr: "francés" };
export const LOCALE_OPTION: Record<Locale, string> = { es: "Español", en: "English", fr: "Français" };

export const ERROR_BANNER = "No pudimos guardar. Probá de nuevo.";
export const SESSION_BANNER = "Se cerró la sesión. Entrá de nuevo: el último cambio no se guardó.";
export const DAY_CLOSED = "Ese día está cerrado a esa hora. Abrilo en Semana para cargar la reserva.";

const capitalize = (s: string) => s.charAt(0).toUpperCase() + s.slice(1);

/** "Viernes 27 de noviembre". */
export const longDate = (date: string) => capitalize(formatDate(date, "es-AR", { weekday: "long", day: "numeric", month: "long" }).replace(",", ""));
/** "viernes 27 de noviembre". */
export const longDateLowercase = (date: string) => formatDate(date, "es-AR", { weekday: "long", day: "numeric", month: "long" }).replace(",", "");
/** "hoy", "mañana", "ayer" o "sáb 28/11". */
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
 * El error de una acción, escrito. `contexto` cambia la frase de "sin mesa": en Nueva se eligen mesas y se fuerza;
 * en Editar se elige otra mesa; al deshacer, "No pudimos deshacer…".
 */
export function errorText(error: ActionErrorCode, d: PanelErrorDetail = {}, context: "nueva" | "editar" | "deshacer" | "otro" = "otro"): string {
  const time = d.time ? shortTime(d.time) : "esa hora";
  switch (error) {
    case "sin_cupo":
    case "grupo_grande":
      if (context === "deshacer") return `No pudimos deshacer: ${tablePhrase(d.table).toLowerCase()} ya está ocupada. Elegí otra.`;
      if (context === "nueva") return `No hay mesa libre para ${d.partySize ?? ""} a las ${time}. Elegí mesas y forzá.`;
      return `No hay mesa para ${d.partySize ?? ""} a las ${time}. Elegí otra mesa o forzá.`;
    case "mesa_ocupada":
      if (d.reason === "varias") return "Para juntar mesas, tocá Forzar: la reserva queda forzada.";
      if (d.reason === "capacidad") return `${tablePhrase(d.table)} no es para ${d.partySize}. Elegí otra o forzá.`;
      return `${tablePhrase(d.table)} está ocupada a las ${time}. Elegí otra o forzá.`;
    case "dia_cerrado":
      return DAY_CLOSED;
    case "datos_invalidos":
      return d.fields?.length ? fieldsSummary(d.fields) : "Revisá los datos.";
    case "no_encontrada":
      return "No encontramos esa reserva. Tocá Actualizar datos en Avisos.";
    case "transicion_invalida":
      return "Esa reserva cambió mientras tanto. Cerrá la hoja y volvé a abrirla.";
    case "fuera_de_servicio":
      if (context === "editar") return "Esa reserva es de un día que ya pasó: no se edita.";
      return "Llegaron, Mesa liberada y No vino son solo para reservas de hoy o de ayer.";
    case "sin_llegada":
      return "Primero marcá Llegaron.";
    case "sesion_vencida":
      return SESSION_BANNER;
    default:
      return ERROR_BANNER;
  }
}
