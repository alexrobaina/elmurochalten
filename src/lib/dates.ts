// Toda conversión de fechas y horas pasa por acá (ver arquitectura, "Fechas y horas").
// `fecha` YYYY-MM-DD y `hora` HH:mm, siempre en hora de El Chaltén.
// America/Argentina/Rio_Gallegos es UTC−3 todo el año, sin horario de verano (AD-7).
export const ZONA = "America/Argentina/Rio_Gallegos";
const DESFASE = "-03:00";

const RE_FECHA = /^\d{4}-(0[1-9]|1[0-2])-(0[1-9]|[12]\d|3[01])$/;
const RE_HORA = /^([01]\d|2[0-3]):[0-5]\d$/;

export const esFecha = (s: unknown): s is string => typeof s === "string" && RE_FECHA.test(s) && fechaValida(s);
export const esHora = (s: unknown): s is string => typeof s === "string" && RE_HORA.test(s);

function fechaValida(fecha: string) {
  const d = new Date(`${fecha}T00:00:00Z`);
  return !Number.isNaN(d.getTime()) && d.toISOString().slice(0, 10) === fecha;
}

const partes = new Intl.DateTimeFormat("en-CA", {
  timeZone: ZONA,
  year: "numeric",
  month: "2-digit",
  day: "2-digit",
  hour: "2-digit",
  minute: "2-digit",
  hourCycle: "h23",
});

function enChalten(instante: Date) {
  const p = Object.fromEntries(partes.formatToParts(instante).map((x) => [x.type, x.value]));
  return { fecha: `${p.year}-${p.month}-${p.day}`, hora: `${p.hour}:${p.minute}` };
}

/** Fecha (YYYY-MM-DD) de El Chaltén en ese instante. */
export const fechaEnChalten = (instante: Date) => enChalten(instante).fecha;
/** Hora (HH:mm) de El Chaltén en ese instante. */
export const horaEnChalten = (instante: Date) => enChalten(instante).hora;

/** Instante de una fecha y hora de El Chaltén. */
export function instante(fecha: string, hora = "00:00"): Date {
  return new Date(`${fecha}T${hora}:00${DESFASE}`);
}

export function sumarDias(fecha: string, dias: number): string {
  const d = new Date(`${fecha}T12:00:00Z`);
  d.setUTCDate(d.getUTCDate() + dias);
  return d.toISOString().slice(0, 10);
}

export function sumarMinutos(t: Date, minutos: number): Date {
  return new Date(t.getTime() + minutos * 60_000);
}

/** 1 = lunes … 7 = domingo. */
export function diaSemana(fecha: string): number {
  const d = new Date(`${fecha}T12:00:00Z`).getUTCDay();
  return d === 0 ? 7 : d;
}

/** Fechas de `desde` a `hasta`, inclusive. */
export function rangoFechas(desde: string, hasta: string): string[] {
  const salida: string[] = [];
  for (let f = desde; f <= hasta && salida.length < 400; f = sumarDias(f, 1)) salida.push(f);
  return salida;
}

/** Valor de hora que Sheets devuelve como fracción del día (0.8125 = 19:30) a HH:mm. */
export function fraccionAHora(fraccion: number): string | null {
  if (!(fraccion >= 0 && fraccion < 1)) return null;
  const minutos = Math.round(fraccion * 24 * 60);
  if (minutos >= 24 * 60) return null;
  return `${String(Math.floor(minutos / 60)).padStart(2, "0")}:${String(minutos % 60).padStart(2, "0")}`;
}

/** Formato visible de una fecha en el idioma pedido (sin depender de la zona del navegador). */
export function formatearFecha(fecha: string, locale: string, opciones: Intl.DateTimeFormatOptions): string {
  return new Intl.DateTimeFormat(locale, { ...opciones, timeZone: "UTC" }).format(new Date(`${fecha}T12:00:00Z`));
}
