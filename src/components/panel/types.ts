// Lo que cada página del panel le pasa a sus componentes cliente. Solo datos del equipo (la página verificó la
// sesión); al sitio público no le llega nada de esto.
import type { Schedule } from "@/features/bookings/contract";
import type { Closure, Table, Booking, Snapshot } from "@/features/bookings/types";

export type PanelContext = {
  tables: Table[];
  /** Reservas confirmadas desde ayer: con esto se proponen mesas en Nueva y Editar (lo que decide es el servidor). */
  bookings: Booking[];
  closures: Closure[];
  schedules: Schedule[];
  grace: number;
  today: string;
  /** ISO del reloj del panel en el servidor. */
  now: string;
};

export const snapshotOf = (c: PanelContext, without?: string): Snapshot => ({
  tables: c.tables,
  closures: c.closures,
  bookings: without ? c.bookings.filter((r) => r.id !== without) : c.bookings,
});

/** Para el aviso de reserva nueva: solo lo que dice el toast. */
export type RecentBooking = { id: string; name: string; partySize: number; date: string; time: string; source: "web" | "panel" };
