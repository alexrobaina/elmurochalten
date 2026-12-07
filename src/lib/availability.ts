// Ventana del widget (AD-15): queryAvailability de 1 a max_personas_reserva, calculada en el servidor con las
// lecturas cacheadas. Puede estar hasta 60 s atrasada (AD-10); lo que decide el cupo es la lectura sin caché
// de createBooking. Cada escritura vence `sheet:bookings` con updateTag y la página se regenera.
import { cacheLife, cacheTag } from "next/cache";
import { getConfig } from "@/features/config/service";
import type { AvailabilityByPartySize } from "@/features/bookings/contract";
import { availabilityByPartySize } from "@/features/bookings/tables";
import { tablePhotoUrl } from "@/content/images";
import { getRepos, getBookingDeps } from "./container";
import { log } from "./log";
import { TAGS } from "./tags";

/** Cambia las claves de foto de la ventana por su URL: al navegador nunca le llegan datos de Mesas. */
export function withPhotoUrls(v: AvailabilityByPartySize): AvailabilityByPartySize {
  return Object.fromEntries(
    Object.entries(v).map(([p, { largeGroup, days }]) => [
      p,
      { largeGroup, days: days.map((d) => (d.photo ? { ...d, photo: tablePhotoUrl(d.photo) } : d)) },
    ]),
  );
}

/** null: la planilla no respondió o faltan servicios; el widget ofrece WhatsApp (AD-18). */
export async function loadAvailability(): Promise<AvailabilityByPartySize | null> {
  "use cache: remote";
  cacheTag(TAGS.bookings, TAGS.closures, TAGS.tables, TAGS.schedules, TAGS.config);
  try {
    const [repos, bookingDeps] = await Promise.all([getRepos(), getBookingDeps()]);
    const [{ config, available }, schedules, snapshot] = await Promise.all([
      getConfig(repos.config),
      repos.schedules.readSchedules(),
      repos.bookings.readSnapshot(),
    ]);
    if (!bookingDeps || !available || !schedules.ok || !snapshot.ok) {
      cacheLife({ stale: 60, revalidate: 60, expire: 300 });
      return null;
    }
    cacheLife({ stale: 60, revalidate: 60, expire: 60 * 60 * 24 });
    return withPhotoUrls(availabilityByPartySize({ schedules: schedules.data, config, now: new Date(), snapshot: snapshot.data }));
  } catch (error) {
    log({ event: "availability_unavailable", error });
    cacheLife({ stale: 60, revalidate: 60, expire: 300 });
    return null;
  }
}
