// Every date and time conversion goes through here (see architecture, "Fechas y horas").
// `date` YYYY-MM-DD and `time` HH:mm, always in El Chaltén time.
// America/Argentina/Rio_Gallegos is UTC−3 all year round, with no daylight saving time (AD-7).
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

/** El Chaltén date (YYYY-MM-DD) at that instant. */
export const chaltenDate = (instant: Date) => chaltenParts(instant).date;
/** El Chaltén time (HH:mm) at that instant. */
export const chaltenTime = (instant: Date) => chaltenParts(instant).time;

/** Instant of an El Chaltén date and time. */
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

/** 1 = Monday … 7 = Sunday. */
export function weekday(date: string): number {
  const d = new Date(`${date}T12:00:00Z`).getUTCDay();
  return d === 0 ? 7 : d;
}

/** Dates from `from` to `to`, inclusive. */
export function dateRange(from: string, to: string): string[] {
  const output: string[] = [];
  for (let f = from; f <= to && output.length < 400; f = addDays(f, 1)) output.push(f);
  return output;
}

/** Time value that Sheets returns as a fraction of the day (0.8125 = 19:30) to HH:mm. */
export function fractionToTime(fraction: number): string | null {
  if (!(fraction >= 0 && fraction < 1)) return null;
  const minutes = Math.round(fraction * 24 * 60);
  if (minutes >= 24 * 60) return null;
  return `${String(Math.floor(minutes / 60)).padStart(2, "0")}:${String(minutes % 60).padStart(2, "0")}`;
}

/**
 * A date with its weekday, as the ticket, mails and WhatsApp say it: "viernes 27 de noviembre" (Spanish without Intl's
 * comma, as always), "Freitag, 27. November", "sexta-feira, 27 de novembro" (the others as Intl writes them).
 */
export function weekdayDate(date: string, intlLocale: string): string {
  const s = formatDate(date, intlLocale, { weekday: "long", day: "numeric", month: "long" });
  return intlLocale.startsWith("es") ? s.replace(",", "") : s;
}

/** Display format of a date in the requested locale (independent of the browser's time zone). */
export function formatDate(date: string, intlLocale: string, options: Intl.DateTimeFormatOptions): string {
  return new Intl.DateTimeFormat(intlLocale, { ...options, timeZone: "UTC" }).format(new Date(`${date}T12:00:00Z`));
}
