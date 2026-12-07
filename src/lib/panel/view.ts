// Lo que cada página del panel arma con los datos leídos: el contexto de los componentes cliente, las reservas
// recientes (aviso de nueva) y los avisos (el punto de la barra).
import type { PanelContext, RecentBooking } from "@/components/panel/types";
import { buildNotices } from "@/features/bookings/board";
import { chaltenDate, addDays } from "@/lib/dates";
import type { PanelData } from "./data";

export function contextOf(d: PanelData): PanelContext {
  const today = chaltenDate(d.now);
  const yesterday = addDays(today, -1);
  return {
    tables: d.snapshot.tables,
    bookings: d.snapshot.bookings.filter((r) => r.status === "confirmada" && r.date >= yesterday),
    closures: d.snapshot.closures.filter((b) => b.status === "activo" && b.to >= yesterday),
    schedules: d.schedules,
    grace: d.config.tolerancia_min,
    today,
    now: d.now.toISOString(),
  };
}

const DAY_MS = 24 * 60 * 60 * 1000;

export function recentOf(d: PanelData): RecentBooking[] {
  const from = d.now.getTime() - DAY_MS;
  return d.snapshot.bookings
    .filter((r) => Date.parse(r.createdAt) >= from)
    .map((r) => ({ id: r.id, name: r.name, partySize: r.partySize, date: r.date, time: r.time, source: r.source }));
}

export const noticesOf = (d: PanelData) => buildNotices(d.snapshot, d.config, d.now);
