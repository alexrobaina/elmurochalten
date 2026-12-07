"use server";
// Booking server actions (AD-15, AD-5). They work without JS.
// `book`: validates, applies the honeypot and the per-IP limit, and calls createBooking (lock, spreadsheet, mail).
// `cancel`: the POST from the booking page.
import { updateTag } from "next/cache";
import { headers } from "next/headers";
import { ulid } from "ulid";
import { getConfig } from "@/features/config/service";
import { DEFAULT_CONFIG, type Config } from "@/features/config/types";
import type { BookingFormState, BookingSummary } from "@/features/bookings/contract";
import { cancelBooking, createBooking, type BookingDeps, type CancelError } from "@/features/bookings/service";
import { validateBookingInput } from "@/features/bookings/validation";
import { groupWhatsappLink, bookingWhatsappLink } from "@/features/bookings/whatsapp";
import { tablePhotoUrl } from "@/content/images";
import { getRepos, getBookingDeps } from "@/lib/container";
import { isLocale, type Locale } from "@/lib/i18n";
import { log } from "@/lib/log";
import { TAGS } from "@/lib/tags";
import { withPhotoUrls } from "@/lib/availability";

const FIELDS = ["date", "time", "partySize", "name", "phone", "email", "note", "acceptShared"] as const;

/** AD-15 limit: 5 attempts per IP every 10 minutes. */
const ATTEMPTS_PER_IP = 5;
const IP_WINDOW_SEC = 600;

/** Changes to Reservas show up on the next load (AD-10). Outside Next (tests) it does nothing. */
function refreshBookings() {
  try {
    updateTag(TAGS.bookings);
  } catch (error) {
    log({ event: "update_tag_failed", error });
  }
}

async function clientIp(): Promise<string> {
  try {
    const h = await headers();
    return h.get("x-forwarded-for")?.split(",")[0]?.trim() || h.get("x-real-ip") || "desconocida";
  } catch {
    return "desconocida";
  }
}

async function readConfig(): Promise<Config> {
  try {
    return (await getConfig((await getRepos()).config)).config;
  } catch {
    return { ...DEFAULT_CONFIG };
  }
}

async function loadBookingDeps(): Promise<BookingDeps | null> {
  try {
    return await getBookingDeps();
  } catch (error) {
    log({ event: "booking_no_deps", error });
    return null;
  }
}

export async function book(_previous: BookingFormState, form: FormData): Promise<BookingFormState> {
  const read = (k: string) => {
    const v = form.get(k);
    return typeof v === "string" ? v : "";
  };
  const values = Object.fromEntries(FIELDS.map((k) => [k, read(k).slice(0, 500)]));
  const locale: Locale = isLocale(read("locale")) ? (read("locale") as Locale) : "es";

  // Honeypot: people don't see this field.
  if (read("website")) {
    log({ event: "booking_honeypot" });
    return { status: "error", error: "invalid_data" };
  }

  const v = validateBookingInput({ ...values, locale, requestId: read("requestId") || ulid(), note: values.note || undefined });
  if (!v.ok) return { status: "error", error: "invalid_data", fields: v.fields, values };
  const input = v.data;
  const booking: BookingSummary = { date: input.date, time: input.time, partySize: input.partySize, name: input.name, note: input.note };
  const viaWhatsapp = (error: "service_unavailable" | "busy_retry", number: string): BookingFormState => ({
    status: "error",
    error,
    booking,
    values,
    whatsapp: bookingWhatsappLink(number, booking, locale),
  });

  const deps = await loadBookingDeps();
  if (!deps) return viaWhatsapp("service_unavailable", (await readConfig()).whatsapp);

  // Per-IP limit (AD-15): returns the same code as "many people at once" (EXPERIENCE.md).
  try {
    const attempts = await deps.lock.count(`limite:${deps.environment}:reservas:${await clientIp()}`, IP_WINDOW_SEC);
    if (attempts > ATTEMPTS_PER_IP) {
      log({ event: "booking_ip_limit", bookingId: input.requestId });
      return viaWhatsapp("busy_retry", (await readConfig()).whatsapp);
    }
  } catch (error) {
    log({ event: "booking_limit_unavailable", error });
  }

  // Lock busy: one automatic retry with the same requestId; if it fails again, WhatsApp.
  let r = await createBooking(input, deps);
  if (!r.ok && r.error === "busy_retry") r = await createBooking(input, deps);

  if (r.ok) {
    refreshBookings();
    const { booking: row, shared, photo, cancelLink } = r.data;
    return {
      status: "confirmed",
      booking: {
        id: row.id,
        date: row.date,
        time: row.time,
        partySize: row.partySize,
        name: row.name,
        email: row.email,
        locale: row.locale,
        shared,
        photo: tablePhotoUrl(photo),
        cancelLink,
      },
    };
  }

  const config = await readConfig();
  switch (r.error) {
    case "service_unavailable":
    case "busy_retry":
      return viaWhatsapp(r.error, config.whatsapp);
    case "large_group":
      return {
        status: "error",
        error: "large_group",
        values,
        booking,
        whatsapp:
          input.partySize > config.max_personas_reserva
            ? groupWhatsappLink(config.whatsapp, config.max_personas_reserva, locale)
            : bookingWhatsappLink(config.whatsapp, booking, locale),
      };
    case "no_availability":
    case "outside_window":
    case "shared_only":
      // The page cache fell behind: expire it; the widget already uses the availability read under the lock.
      refreshBookings();
      return {
        status: "error",
        error: r.error,
        values,
        ...(r.availability ? { availability: withPhotoUrls(r.availability) } : {}),
        ...(r.photo ? { photo: tablePhotoUrl(r.photo) } : {}),
      };
    default:
      return { status: "error", error: r.error, values };
  }
}

export type CancelFormState = { status: "idle" } | { status: "cancelled" } | { status: "error"; error: CancelError };

/** The POST from the booking page: cancels with one tap (AD-5). With the lock busy, one retry. */
export async function cancel(_previous: CancelFormState, form: FormData): Promise<CancelFormState> {
  const id = String(form.get("id") ?? "");
  const signature = String(form.get("f") ?? "");
  const deps = await loadBookingDeps();
  if (!deps) return { status: "error", error: "service_unavailable" };
  let r = await cancelBooking(id, signature, deps);
  if (!r.ok && r.error === "busy_retry") r = await cancelBooking(id, signature, deps);
  if (!r.ok) return { status: "error", error: r.error };
  refreshBookings();
  return { status: "cancelled" };
}
