// Borde entre la interfaz y las reservas (AD-15). Lo usan el widget, la server action y el servicio.
// Este archivo no importa nada de servidor: el widget lo usa en el navegador.
import { chaltenDate, instant, addDays, addMinutes } from "@/lib/dates";
import type { Locale } from "@/lib/i18n";
import type { Config } from "@/features/config/types";

export const BOOKING_ERROR_CODES = [
  "sin_cupo",
  "solo_compartida",
  "fuera_de_ventana",
  "grupo_grande",
  "datos_invalidos",
  "ocupado_reintentar",
  "servicio_no_disponible",
] as const;
export type BookingErrorCode = (typeof BOOKING_ERROR_CODES)[number];

/** Hoja Horarios: a qué horas se puede llegar cada día. `weekday` 1 = lunes … 7 = domingo. */
export type Schedule = { weekday: number; time: string; active: boolean };

/** Entrada de createBooking. Todo es obligatorio salvo `nota`. */
export type BookingInput = {
  /** ULID generado en el formulario; es el `id` de la reserva y se deduplica dentro del candado. */
  requestId: string;
  date: string;
  time: string;
  partySize: number;
  name: string;
  /** E.164. */
  phone: string;
  email: string;
  locale: Locale;
  note?: string;
  /** FALSE por defecto: nadie se sienta en una compartida sin haberlo aceptado. */
  acceptShared: boolean;
};

export type BookingSummary = Pick<BookingInput, "date" | "time" | "partySize" | "name" | "note">;

/** Lo que el sitio público sabe de una reserva confirmada: nunca el número de mesa (AD-4, AD-6). */
export type BookingTicket = {
  id: string;
  date: string;
  time: string;
  partySize: number;
  name: string;
  email: string;
  locale: Locale;
  shared: boolean;
  /** URL de la foto de la mesa compartida. */
  photo?: string;
  /** Página de la reserva, con firma (cancelLink). */
  cancelLink: string;
};

// Ventana del widget (AD-15): por cada día, su estado y el de cada horario, para unas personas.
export type DayStatus = "libre" | "compartida" | "completo" | "cerrado" | "no_abre";
export type SlotStatus = "libre" | "compartida" | "completo" | "bloqueada" | "pasada";
export type AvailabilitySlot = { time: string; status: SlotStatus; shared: boolean };
/** `foto`: clave del manifiesto (en el servicio) o URL (en el widget) de la mesa compartida. */
export type AvailabilityDay = { date: string; status: DayStatus; times: AvailabilitySlot[]; photo?: string };
/** `largeGroup`: ninguna mesa web activa admite a esas personas (sale por WhatsApp). */
export type PartyAvailability = { largeGroup: boolean; days: AvailabilityDay[] };
/** De 1 a `max_personas_reserva` personas: el widget no vuelve al servidor al cambiar las personas. */
export type AvailabilityByPartySize = Record<number, PartyAvailability>;

/** Lo que devuelve la server action del widget. */
export type BookingFormState =
  | { status: "inicial" }
  | { status: "confirmada"; booking: BookingTicket }
  | {
      status: "error";
      error: BookingErrorCode;
      /** Con servicio_no_disponible, grupo_grande u ocupado_reintentar: link wa.me con la reserva escrita. */
      whatsapp?: string;
      booking?: BookingSummary;
      /** Campos con problemas (datos_invalidos). */
      fields?: string[];
      /** Lo que escribió la persona, para no perderlo al volver a mostrar el formulario. */
      values?: Record<string, string>;
      /** Ventana recalculada con la lectura del candado (sin_cupo, solo_compartida, fuera_de_ventana). */
      availability?: AvailabilityByPartySize;
      /** solo_compartida: URL de la foto de la mesa. */
      photo?: string;
    };

export type BookingConfig = Pick<Config, "max_personas_reserva" | "dias_reserva_max" | "minutos_anticipacion_min" | "tolerancia_min">;
type WindowConfig = Pick<BookingConfig, "dias_reserva_max" | "minutos_anticipacion_min">;

/** Días que ofrece el widget: de hoy + minutos_anticipacion_min a hoy + dias_reserva_max. */
export function bookingWindow(now: Date, config: WindowConfig): { from: string; to: string } {
  const today = chaltenDate(now);
  return {
    from: chaltenDate(addMinutes(now, config.minutos_anticipacion_min)),
    to: addDays(today, config.dias_reserva_max),
  };
}

/** Horas de llegada activas para un día de la semana, ordenadas y sin repetir. */
export function arrivalTimes(schedules: Schedule[], day: number): string[] {
  return [...new Set(schedules.filter((h) => h.active && h.weekday === day).map((h) => h.time))].sort();
}

/** Una hora dentro de la anticipación ya no se reserva online: "vení directo". */
export function isPast(date: string, time: string, now: Date, config: Pick<BookingConfig, "minutos_anticipacion_min">): boolean {
  return instant(date, time).getTime() < addMinutes(now, config.minutos_anticipacion_min).getTime();
}

/**
 * Estado del día a partir de sus horas. Sin horas: no abre. Cuentan las horas que todavía se pueden reservar:
 * si alguna está libre, libre; si no, compartida; si todas están bloqueadas, cerrado; si no, completo.
 * Un día con todas sus horas pasadas devuelve null: sale de la tira.
 */
export function dayStatus(times: AvailabilitySlot[]): DayStatus | null {
  if (times.length === 0) return "no_abre";
  const current = times.filter((h) => h.status !== "pasada");
  if (current.length === 0) return null;
  if (current.some((h) => h.status === "libre")) return "libre";
  if (current.some((h) => h.status === "compartida")) return "compartida";
  if (current.every((h) => h.status === "bloqueada")) return "cerrado";
  return "completo";
}

/**
 * La ventana se calcula en el servidor y la página puede servirse un rato después. El navegador vuelve a aplicar
 * solo lo que depende del reloj, con las mismas funciones: saca los días fuera de la ventana, marca "pasada" la
 * hora que entró en la anticipación y recalcula el estado del día.
 */
export function adjustAvailability(v: PartyAvailability, now: Date, config: WindowConfig): PartyAvailability {
  const { from, to } = bookingWindow(now, config);
  const days: AvailabilityDay[] = [];
  for (const d of v.days) {
    if (d.date < from || d.date > to) continue;
    const times = d.times.map((h) =>
      h.status !== "pasada" && isPast(d.date, h.time, now, config) ? { ...h, status: "pasada" as const, shared: false } : h,
    );
    const status = dayStatus(times);
    if (status === null) continue;
    days.push({ ...d, status, times });
  }
  return { largeGroup: v.largeGroup, days };
}
