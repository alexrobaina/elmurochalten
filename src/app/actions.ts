"use server";
// Server actions de reservas (AD-15, AD-5). Funcionan sin JS.
// `reservar`: valida, aplica el honeypot y el límite por IP, y llama a createBooking (candado, planilla, mail).
// `cancelar`: el POST de la página de la reserva.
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

/** Límite de AD-15: 5 intentos por IP cada 10 minutos. */
const ATTEMPTS_PER_IP = 5;
const IP_WINDOW_SEC = 600;

/** Lo que cambió en Reservas se ve en la próxima carga (AD-10). Fuera de Next (tests) no hace nada. */
function refreshBookings() {
  try {
    updateTag(TAGS.bookings);
  } catch (error) {
    log({ event: "update_tag_fallido", error });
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
    log({ event: "reserva_sin_servicios", error });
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

  // Honeypot: las personas no ven este campo.
  if (read("website")) {
    log({ event: "reserva_honeypot" });
    return { status: "error", error: "datos_invalidos" };
  }

  const v = validateBookingInput({ ...values, locale, requestId: read("requestId") || ulid(), note: values.note || undefined });
  if (!v.ok) return { status: "error", error: "datos_invalidos", fields: v.fields, values };
  const input = v.data;
  const booking: BookingSummary = { date: input.date, time: input.time, partySize: input.partySize, name: input.name, note: input.note };
  const viaWhatsapp = (error: "servicio_no_disponible" | "ocupado_reintentar", number: string): BookingFormState => ({
    status: "error",
    error,
    booking,
    values,
    whatsapp: bookingWhatsappLink(number, booking, locale),
  });

  const deps = await loadBookingDeps();
  if (!deps) return viaWhatsapp("servicio_no_disponible", (await readConfig()).whatsapp);

  // Límite por IP (AD-15): devuelve el mismo código que "mucha gente a la vez" (EXPERIENCE.md).
  try {
    const attempts = await deps.lock.count(`limite:${deps.environment}:reservas:${await clientIp()}`, IP_WINDOW_SEC);
    if (attempts > ATTEMPTS_PER_IP) {
      log({ event: "reserva_limite_ip", bookingId: input.requestId });
      return viaWhatsapp("ocupado_reintentar", (await readConfig()).whatsapp);
    }
  } catch (error) {
    log({ event: "reserva_limite_no_disponible", error });
  }

  // Candado ocupado: un reintento automático con la misma clave; si vuelve a fallar, WhatsApp.
  let r = await createBooking(input, deps);
  if (!r.ok && r.error === "ocupado_reintentar") r = await createBooking(input, deps);

  if (r.ok) {
    refreshBookings();
    const { booking: row, shared, photo, cancelLink } = r.data;
    return {
      status: "confirmada",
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
    case "servicio_no_disponible":
    case "ocupado_reintentar":
      return viaWhatsapp(r.error, config.whatsapp);
    case "grupo_grande":
      return {
        status: "error",
        error: "grupo_grande",
        values,
        booking,
        whatsapp:
          input.partySize > config.max_personas_reserva
            ? groupWhatsappLink(config.whatsapp, config.max_personas_reserva, locale)
            : bookingWhatsappLink(config.whatsapp, booking, locale),
      };
    case "sin_cupo":
    case "fuera_de_ventana":
    case "solo_compartida":
      // La caché de la página quedó atrás: se vence, y el widget ya usa la ventana leída bajo el candado.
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

export type CancelFormState = { status: "inicial" } | { status: "cancelada" } | { status: "error"; error: CancelError };

/** El POST de la página de la reserva: cancela con un toque (AD-5). Con el candado ocupado, un reintento. */
export async function cancel(_previous: CancelFormState, form: FormData): Promise<CancelFormState> {
  const id = String(form.get("id") ?? "");
  const signature = String(form.get("f") ?? "");
  const deps = await loadBookingDeps();
  if (!deps) return { status: "error", error: "servicio_no_disponible" };
  let r = await cancelBooking(id, signature, deps);
  if (!r.ok && r.error === "ocupado_reintentar") r = await cancelBooking(id, signature, deps);
  if (!r.ok) return { status: "error", error: r.error };
  refreshBookings();
  return { status: "cancelada" };
}
