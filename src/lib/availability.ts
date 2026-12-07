// Widget availability (AD-15): queryAvailability from 1 to max_personas_reserva, computed on the server from the
// cached reads. It can be up to 60 s stale (AD-10); what decides availability is createBooking's uncached
// read. Every write expires `sheet:bookings` with updateTag and the page is regenerated.
import { cacheLife, cacheTag } from "next/cache";
import { getConfig } from "@/features/config/service";
import type { AvailabilityByPartySize } from "@/features/bookings/contract";
import { availabilityByPartySize } from "@/features/bookings/tables";
import { tablePhotoUrl } from "@/content/images";
import { getRepos, getBookingDeps } from "./container";
import { log } from "./log";
import { TAGS } from "./tags";

/** Replaces the availability's photo keys with their URL: Mesas data never reaches the browser. */
export function withPhotoUrls(v: AvailabilityByPartySize): AvailabilityByPartySize {
  return Object.fromEntries(
    Object.entries(v).map(([p, { largeGroup, days }]) => [
      p,
      { largeGroup, days: days.map((d) => (d.photo ? { ...d, photo: tablePhotoUrl(d.photo) } : d)) },
    ]),
  );
}

/** null: the spreadsheet didn't respond or services are missing; the widget offers WhatsApp (AD-18). */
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
