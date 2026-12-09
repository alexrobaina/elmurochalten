// Display reads, with remote cache and tags (AD-10). A single batchGet fetches the tabs that people
// edit, so each regeneration spends one read out of the 60 per minute. Reservas and Bloqueos have their
// own 60 s read. What decides availability is the bookings repo's uncached read (under the lock).
import { cacheLife, cacheTag } from "next/cache";
import { log } from "@/lib/log";
import { TAGS } from "@/lib/tags";
import { batchGet, isMissingSheet } from "./client";
import type { SheetValues } from "./parsers";
import { isBuildPhase } from "./fallback";

export { TAGS };

export const PUBLIC_SHEETS = ["Secciones", "Carta", "Horarios", "Mesas", "Config"] as const;
export type PublicSheets = Record<(typeof PUBLIC_SHEETS)[number], SheetValues>;

export const BOOKING_SHEETS = ["Reservas", "Bloqueos"] as const;
export type BookingSheets = Record<(typeof BOOKING_SHEETS)[number], SheetValues>;

/** Everything an AD-3 operation reads, in a single uncached call. */
export const WRITE_SHEETS = ["Reservas", "Bloqueos", "Horarios", "Mesas", "Config"] as const;


/**
 * The public tabs. If Sheets fails:
 * - at runtime the error is rethrown: the previous entry keeps being served and Next keeps the last
 *   generated version of the page (the error is never cached);
 * - during the build (no previous entry) it returns null briefly: the page renders without the menu and
 *   with a notice, and it retries after a minute.
 */
export async function readPublicSheets(): Promise<PublicSheets | null> {
  "use cache: remote";
  cacheTag(TAGS.sections, TAGS.menu, TAGS.schedules, TAGS.tables, TAGS.config);
  try {
    const sheets = await batchGet(PUBLIC_SHEETS);
    // 600 s of freshness; the stale entry keeps being served (and regenerated in the background) for up to 30 days.
    cacheLife({ stale: 300, revalidate: 600, expire: 60 * 60 * 24 * 30 });
    return sheets;
  } catch (error) {
    if (!isBuildPhase()) throw error;
    log({ event: "sheets_read_failed_build", error });
    cacheLife({ stale: 60, revalidate: 60, expire: 600 });
    return null;
  }
}

/** Reservas and Bloqueos for display (widget, booking page): 60 s. Same failure policy. */
export async function readBookingSheets(): Promise<BookingSheets | null> {
  "use cache: remote";
  cacheTag(TAGS.bookings, TAGS.closures);
  try {
    const sheets = await batchGet(BOOKING_SHEETS);
    cacheLife({ stale: 60, revalidate: 60, expire: 60 * 60 * 24 });
    return sheets;
  } catch (error) {
    if (!isBuildPhase()) throw error;
    log({ event: "sheets_read_failed_build", error });
    cacheLife({ stale: 60, revalidate: 60, expire: 600 });
    return null;
  }
}

/** Textos as read for display: its values, or `missing` while the spreadsheet hasn't been migrated (no tab). */
export type TextSheetRead = { values: SheetValues } | { missing: true };

/**
 * Textos (site texts edited from the panel, AD-21), apart from readPublicSheets so a missing tab can't break the menu or
 * bookings: never in PUBLIC_SHEETS. Same freshness as the public tabs; saving from the panel expires `sheet:texts`.
 * A missing tab is cached briefly (a minute), so the migration shows soon and the site doesn't ask Sheets on every
 * render. Other failures follow readPublicSheets: rethrown at runtime (the previous entry keeps being served and the
 * repo falls back to the code texts), null during the build.
 */
export async function readTextSheet(): Promise<TextSheetRead | null> {
  "use cache: remote";
  cacheTag(TAGS.texts);
  try {
    const { Textos } = await batchGet(["Textos"] as const);
    cacheLife({ stale: 300, revalidate: 600, expire: 60 * 60 * 24 * 30 });
    return { values: Textos };
  } catch (error) {
    if (isMissingSheet(error)) {
      log({ event: "sheets_texts_missing" });
      cacheLife({ stale: 60, revalidate: 60, expire: 600 });
      return { missing: true };
    }
    if (!isBuildPhase()) throw error;
    log({ event: "sheets_read_failed_build", sheet: "Textos", error });
    cacheLife({ stale: 60, revalidate: 60, expire: 600 });
    return null;
  }
}
