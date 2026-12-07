// Reservas y bloqueos de ejemplo para DATA_SOURCE=local, relativos a hoy, para recorrer el panel: el servicio de
// la noche, una reserva para revisar, un mail que falló, un día cerrado con reservas, un cierre de varios días y
// unas horas cerradas. Solo en desarrollo: nunca llegan a una planilla real (AD-1).
import { ulid } from "ulid";
import { closureToCells, bookingToCells, type SheetValues } from "@/adapters/sheets/parsers";
import { orderRow } from "@/adapters/sheets/rows";
import type { Closure, Booking } from "@/features/bookings/types";
import { chaltenDate, instant, addDays, addMinutes } from "@/lib/dates";

export function panelSamples(bookingsHeader: SheetValues[number], closuresHeader: SheetValues[number], now: Date): { Reservas: SheetValues; Bloqueos: SheetValues } {
  const today = chaltenDate(now);
  const day = (n: number) => addDays(today, n);
  const ago = (min: number) => addMinutes(now, -min).toISOString();
  const a = (date: string, time: string) => instant(date, time).toISOString();

  const r = (p: Partial<Booking> & Pick<Booking, "date" | "time" | "partySize" | "name" | "tableId">): Booking => ({
    id: ulid(),
    phone: "+5492962123456",
    email: `${p.name.toLowerCase().replace(/[^a-z]/g, "")}@example.com`,
    locale: "es",
    shared: false,
    forced: false,
    status: "confirmada",
    source: "web",
    createdAt: ago(60 * 30),
    updatedAt: ago(60 * 30),
    ...p,
  });

  const bookings: Booking[] = [
    // Hoy: el servicio de la noche (Flujo 3).
    r({ date: today, time: "18:00", partySize: 2, name: "Dupont", tableId: "1", locale: "fr", phone: "+33612345678", note: "C’est notre anniversaire" }),
    r({ date: today, time: "18:00", partySize: 3, name: "Rossi", tableId: "6", arrivedAt: a(today, "17:58"), source: "panel" }),
    r({ date: today, time: "19:00", partySize: 4, name: "Müller", tableId: "5", locale: "en", phone: "+447911123401" }),
    r({ date: today, time: "18:00", partySize: 2, name: "García", tableId: "7", arrivedAt: a(today, "18:05") }),
    r({ date: today, time: "20:00", partySize: 2, name: "Camille", tableId: "8", locale: "fr", phone: "+33698765432", createdAt: ago(90), updatedAt: ago(90) }),
    // En una mesa que no está en Mesas: "Sin mesa · revisar".
    r({ date: today, time: "20:00", partySize: 2, name: "Sosa", tableId: "3" }),
    r({ date: today, time: "19:00", partySize: 2, name: "Pérez", tableId: "6", status: "cancelada", updatedAt: ago(120) }),
    // Ayer.
    r({ date: day(-1), time: "20:00", partySize: 2, name: "Brown", tableId: "7", locale: "en", arrivedAt: a(day(-1), "20:02"), releasedAt: a(day(-1), "21:40") }),
    // Mañana: Okafor pasa de 3 a 4 (Flujo 7) con la mesa 2 ocupada.
    r({ date: day(1), time: "19:00", partySize: 3, name: "Okafor", tableId: "6", locale: "en", phone: "+447911123402", createdAt: ago(30), updatedAt: ago(30) }),
    r({ date: day(1), time: "19:00", partySize: 4, name: "Lee", tableId: "2", locale: "en", phone: "+447911123403" }),
    r({ date: day(1), time: "20:00", partySize: 2, name: "Tanaka", tableId: "1", locale: "en", phone: "+447911123404", noticeError: "confirmacion" }),
    // Un día cerrado que tiene reservas (Flujo 5).
    r({ date: day(3), time: "19:00", partySize: 2, name: "Novak", tableId: "1", locale: "en", phone: "+447911123405" }),
    r({ date: day(4), time: "20:00", partySize: 3, name: "Ibarra", tableId: "6" }),
  ];

  const b = (p: Partial<Closure> & Pick<Closure, "from" | "to">): Closure => ({ id: ulid(), status: "activo", createdBy: "equipo@elmuro.local", createdAt: ago(60 * 48), ...p });
  const closures: Closure[] = [
    b({ from: day(3), to: day(3), reason: "Franco del equipo" }),
    b({ from: day(5), to: day(5), fromTime: "18:00", toTime: "19:00", reason: "Evento privado" }),
    b({ from: day(10), to: day(12), reason: "Mantenimiento" }),
  ];

  return {
    Reservas: [[...bookingsHeader], ...bookings.map((x) => orderRow(bookingsHeader, bookingToCells(x)))],
    Bloqueos: [[...closuresHeader], ...closures.map((x) => orderRow(closuresHeader, closureToCells(x)))],
  };
}
