// What each panel page passes to its client components. Team-only data (the page verified the
// session); none of this reaches the public site.
import type { Schedule } from "@/features/bookings/contract";
import type { Closure, Table, Booking, Snapshot } from "@/features/bookings/types";

export type PanelContext = {
  tables: Table[];
  /** Confirmed bookings since yesterday: used to propose tables in New and Edit (the server decides). */
  bookings: Booking[];
  closures: Closure[];
  schedules: Schedule[];
  grace: number;
  today: string;
  /** ISO timestamp of the panel's clock on the server. */
  now: string;
};

export const snapshotOf = (c: PanelContext, without?: string): Snapshot => ({
  tables: c.tables,
  closures: c.closures,
  bookings: without ? c.bookings.filter((r) => r.id !== without) : c.bookings,
});

/** For the new-booking notice: only what the toast says. */
export type RecentBooking = { id: string; name: string; partySize: number; date: string; time: string; source: "web" | "panel" };
