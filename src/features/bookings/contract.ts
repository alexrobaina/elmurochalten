// Boundary between the UI and bookings (AD-15). Used by the widget, the server action and the service.
// This file imports nothing server-side: the widget uses it in the browser.
import { chaltenDate, instant, addDays, addMinutes } from "@/lib/dates";
import type { Locale } from "@/lib/i18n";
import type { Config } from "@/features/config/types";

export const BOOKING_ERROR_CODES = [
  "no_availability",
  "shared_only",
  "outside_window",
  "large_group",
  "invalid_data",
  "busy_retry",
  "service_unavailable",
] as const;
export type BookingErrorCode = (typeof BOOKING_ERROR_CODES)[number];

/** Horarios sheet: what times guests can arrive each day. `weekday` 1 = Monday … 7 = Sunday. */
export type Schedule = { weekday: number; time: string; active: boolean };

/** createBooking input. Everything is required except `note`. */
export type BookingInput = {
  /** ULID generated in the form; it is the booking `id` and is deduplicated inside the lock. */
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
  /** FALSE by default: nobody sits at a shared table without accepting it. */
  acceptShared: boolean;
};

export type BookingSummary = Pick<BookingInput, "date" | "time" | "partySize" | "name" | "note">;

/** What the public site knows about a confirmed booking: never the table number (AD-4, AD-6). */
export type BookingTicket = {
  id: string;
  date: string;
  time: string;
  partySize: number;
  name: string;
  email: string;
  locale: Locale;
  shared: boolean;
  /** URL of the shared table photo. */
  photo?: string;
  /** Booking page, signed (cancelLink). */
  cancelLink: string;
};

// Widget availability (AD-15): for each day, its status and that of each time, for a party size.
export type DayStatus = "free" | "shared" | "full" | "closed" | "not_open";
export type SlotStatus = "free" | "shared" | "full" | "blocked" | "past";
export type AvailabilitySlot = { time: string; status: SlotStatus; shared: boolean };
/** `photo`: manifest key (in the service) or URL (in the widget) of the shared table. */
export type AvailabilityDay = { date: string; status: DayStatus; times: AvailabilitySlot[]; photo?: string };
/** `largeGroup`: no active web table fits that party size (goes to WhatsApp). */
export type PartyAvailability = { largeGroup: boolean; days: AvailabilityDay[] };
/** From 1 to `max_personas_reserva` guests: the widget does not go back to the server when the party size changes. */
export type AvailabilityByPartySize = Record<number, PartyAvailability>;

/** What the widget's server action returns. */
export type BookingFormState =
  | { status: "idle" }
  | { status: "confirmed"; booking: BookingTicket }
  | {
      status: "error";
      error: BookingErrorCode;
      /** With service_unavailable, large_group or busy_retry: wa.me link with the booking written out. */
      whatsapp?: string;
      booking?: BookingSummary;
      /** Fields with problems (invalid_data). */
      fields?: string[];
      /** What the person typed, so it is not lost when the form is shown again. */
      values?: Record<string, string>;
      /** Availability recomputed from the read under the lock (no_availability, shared_only, outside_window). */
      availability?: AvailabilityByPartySize;
      /** shared_only: URL of the table photo. */
      photo?: string;
    };

export type BookingConfig = Pick<Config, "max_personas_reserva" | "dias_reserva_max" | "minutos_anticipacion_min" | "tolerancia_min">;
type WindowConfig = Pick<BookingConfig, "dias_reserva_max" | "minutos_anticipacion_min">;

/** Days the widget offers: from today + minutos_anticipacion_min to today + dias_reserva_max. */
export function bookingWindow(now: Date, config: WindowConfig): { from: string; to: string } {
  const today = chaltenDate(now);
  return {
    from: chaltenDate(addMinutes(now, config.minutos_anticipacion_min)),
    to: addDays(today, config.dias_reserva_max),
  };
}

/** Active arrival times for a weekday, sorted and deduplicated. */
export function arrivalTimes(schedules: Schedule[], day: number): string[] {
  return [...new Set(schedules.filter((h) => h.active && h.weekday === day).map((h) => h.time))].sort();
}

/** A time within the lead time can no longer be booked online: "vení directo". */
export function isPast(date: string, time: string, now: Date, config: Pick<BookingConfig, "minutos_anticipacion_min">): boolean {
  return instant(date, time).getTime() < addMinutes(now, config.minutos_anticipacion_min).getTime();
}

/**
 * Day status from its times. No times: not open. Only times that can still be booked count:
 * if any is free, free; otherwise shared; if all are blocked, closed; otherwise full.
 * A day with all its times past returns null: it leaves the strip.
 */
export function dayStatus(times: AvailabilitySlot[]): DayStatus | null {
  if (times.length === 0) return "not_open";
  const current = times.filter((h) => h.status !== "past");
  if (current.length === 0) return null;
  if (current.some((h) => h.status === "free")) return "free";
  if (current.some((h) => h.status === "shared")) return "shared";
  if (current.every((h) => h.status === "blocked")) return "closed";
  return "full";
}

/**
 * Availability is computed on the server and the page may be served a while later. The browser reapplies
 * only what depends on the clock, with the same functions: drops days outside the window, marks as "past" the
 * times that fell within the lead time and recomputes the day status.
 */
export function adjustAvailability(v: PartyAvailability, now: Date, config: WindowConfig): PartyAvailability {
  const { from, to } = bookingWindow(now, config);
  const days: AvailabilityDay[] = [];
  for (const d of v.days) {
    if (d.date < from || d.date > to) continue;
    const times = d.times.map((h) =>
      h.status !== "past" && isPast(d.date, h.time, now, config) ? { ...h, status: "past" as const, shared: false } : h,
    );
    const status = dayStatus(times);
    if (status === null) continue;
    days.push({ ...d, status, times });
  }
  return { largeGroup: v.largeGroup, days };
}
