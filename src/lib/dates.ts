// Toda conversión de fechas y horas pasa por acá (ver arquitectura, "Fechas y horas").
// `fecha` YYYY-MM-DD y `hora` HH:mm, siempre en hora de El Chaltén.
// America/Argentina/Rio_Gallegos es UTC−3 todo el año, sin horario de verano (AD-7).
export const TIME_ZONE = "America/Argentina/Rio_Gallegos";
const UTC_OFFSET = "-03:00";

const DATE_RE = /^\d{4}-(0[1-9]|1[0-2])-(0[1-9]|[12]\d|3[01])$/;
const TIME_RE = /^([01]\d|2[0-3]):[0-5]\d$/;

export const isDate = (s: unknown): s is string => typeof s === "string" && DATE_RE.test(s) && isValidDate(s);
export const isTime = (s: unknown): s is string => typeof s === "string" && TIME_RE.test(s);

function isValidDate(date: string) {
  const d = new Date(`${date}T00:00:00Z`);
  return !Number.isNaN(d.getTime()) && d.toISOString().slice(0, 10) === date;
}

const parts = new Intl.DateTimeFormat("en-CA", {
  timeZone: TIME_ZONE,
  year: "numeric",
  month: "2-digit",
  day: "2-digit",
  hour: "2-digit",
  minute: "2-digit",
  hourCycle: "h23",
});

function chaltenParts(instant: Date) {
  const p = Object.fromEntries(parts.formatToParts(instant).map((x) => [x.type, x.value]));
  return { date: `${p.year}-${p.month}-${p.day}`, time: `${p.hour}:${p.minute}` };
}

/** Fecha (YYYY-MM-DD) de El Chaltén en ese instante. */
export const chaltenDate = (instant: Date) => chaltenParts(instant).date;
/** Hora (HH:mm) de El Chaltén en ese instante. */
export const chaltenTime = (instant: Date) => chaltenParts(instant).time;

/** Instante de una fecha y hora de El Chaltén. */
export function instant(date: string, time = "00:00"): Date {
  return new Date(`${date}T${time}:00${UTC_OFFSET}`);
}

export function addDays(date: string, days: number): string {
  const d = new Date(`${date}T12:00:00Z`);
  d.setUTCDate(d.getUTCDate() + days);
  return d.toISOString().slice(0, 10);
}

export function addMinutes(t: Date, minutes: number): Date {
  return new Date(t.getTime() + minutes * 60_000);
}

/** 1 = lunes … 7 = domingo. */
export function weekday(date: string): number {
  const d = new Date(`${date}T12:00:00Z`).getUTCDay();
  return d === 0 ? 7 : d;
}

/** Fechas de `desde` a `hasta`, inclusive. */
export function dateRange(from: string, to: string): string[] {
  const output: string[] = [];
  for (let f = from; f <= to && output.length < 400; f = addDays(f, 1)) output.push(f);
  return output;
}

/** Valor de hora que Sheets devuelve como fracción del día (0.8125 = 19:30) a HH:mm. */
export function fractionToTime(fraction: number): string | null {
  if (!(fraction >= 0 && fraction < 1)) return null;
  const minutes = Math.round(fraction * 24 * 60);
  if (minutes >= 24 * 60) return null;
  return `${String(Math.floor(minutes / 60)).padStart(2, "0")}:${String(minutes % 60).padStart(2, "0")}`;
}

/** Formato visible de una fecha en el idioma pedido (sin depender de la zona del navegador). */
export function formatDate(date: string, intlLocale: string, options: Intl.DateTimeFormatOptions): string {
  return new Intl.DateTimeFormat(intlLocale, { ...options, timeZone: "UTC" }).format(new Date(`${date}T12:00:00Z`));
}
