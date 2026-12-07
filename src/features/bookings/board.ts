// Lo que muestra el panel (AD-4, AD-8, AD-19), en funciones puras y sin E/S: el tablero y la lista de Hoy, la
// Semana y las secciones de Avisos. Usan las mismas funciones de cupo que la web (tables.ts); acá no hay reglas
// nuevas, solo cómo se ven. El panel está solo en español (AD-8), así que los textos se arman acá.
import type { Config } from "@/features/config/types";
import { weekday, chaltenTime, instant, dateRange, addDays, addMinutes, chaltenDate } from "@/lib/dates";
import { arrivalTimes, type Schedule } from "./contract";
import { isClosed, closureCovers, freeUntil, freeSeats, tableIdsOf, occupies } from "./tables";
import type { Closure, Table, RowProblem, Booking, Snapshot } from "./types";

/** "19:00" → "19"; "19:30" se queda. */
export const shortTime = (h: string) => (h.endsWith(":00") ? String(Number(h.slice(0, 2))) : h);
/** Hora de El Chaltén de un timestamp ISO ("2026-11-27T21:05:00Z" → "18:05"). */
export const timeOf = (iso: string) => {
  const t = Date.parse(iso);
  return Number.isNaN(t) ? "" : chaltenTime(new Date(t));
};
export const partySizeText = (n: number) => `${n} ${n === 1 ? "persona" : "personas"}`;

/** "mesa 1", "mesas 7 y 8", "sin mesa". */
export function tablesText(r: Pick<Booking, "tableId">): string {
  const ids = tableIdsOf(r);
  if (!ids.length) return "sin mesa";
  if (ids.length === 1) return `mesa ${ids[0]}`;
  return `mesas ${ids.slice(0, -1).join(", ")} y ${ids[ids.length - 1]}`;
}

/** Capacidad escrita de una mesa: "2 lugares", "3 a 4", "8 lugares, compartida". */
export function capacity(m: Table): string {
  if (m.shared) return `${m.maxPartySize} lugares, compartida`;
  if (m.minPartySize === m.maxPartySize) return `${m.maxPartySize} ${m.maxPartySize === 1 ? "lugar" : "lugares"}`;
  return `${m.minPartySize} a ${m.maxPartySize}`;
}
/** Para lectores: "2 lugares", "3 a 4 lugares", "compartida, 8 lugares". */
export function capacityLong(m: Table): string {
  if (m.shared) return `compartida, ${m.maxPartySize} lugares`;
  if (m.minPartySize === m.maxPartySize) return capacity(m);
  return `${m.minPartySize} a ${m.maxPartySize} lugares`;
}

/**
 * Por qué una reserva confirmada está "en conflicto" (AD-4), o null: alguna de sus mesas no existe o está inactiva,
 * o sin `forzada` comparte una mesa propia ocupada en la misma hora con otra (o se pasa de los lugares de una
 * compartida). El panel la muestra; nada se corrige solo.
 */
export function conflictOf(r: Booking, snap: Snapshot): string | null {
  if (r.status !== "confirmada") return null;
  const ids = tableIdsOf(r);
  if (!ids.length) return "no tiene mesa";
  for (const id of ids) {
    const m = snap.tables.find((x) => x.id === id);
    if (!m) return `la mesa ${id} no existe`;
    if (!m.active) return `la mesa ${id} está inactiva`;
  }
  if (r.forced) return null;
  for (const id of ids) {
    const m = snap.tables.find((x) => x.id === id) as Table;
    const others = snap.bookings.filter((o) => o.id !== r.id && tableIdsOf(o).includes(id));
    if (!m.shared) {
      // Se pisan si las dos ocupan la mesa a la hora de la que llega más tarde: una reserva liberada antes de
      // esa hora dejó la mesa para la otra (Flujo 3: García libera la 7 a las 19:40 para la de las 20).
      const clashes = others.find((o) => {
        const h = r.time > o.time ? r.time : o.time;
        return occupies(r, r.date, h) && occupies(o, r.date, h);
      });
      if (clashes) return `la mesa ${id} también la tiene ${clashes.name}`;
    } else if (occupies(r, r.date, r.time) && freeSeats(m, r.date, r.time, snap.bookings.filter((o) => o.id !== r.id)) < r.partySize) {
      return `la mesa ${id} se pasa de lugares`;
    }
  }
  return null;
}

/** Mesa inexistente, inactiva o vacía: va en la fila "Sin mesa · revisar" en lugar de una fila de mesa. */
export const noValidTable = (r: Booking, tables: Table[]) => {
  const ids = tableIdsOf(r);
  return !ids.length || ids.some((id) => !tables.find((m) => m.id === id && m.active));
};

export type ItemStatus = "confirmada" | "llegaron" | "liberada" | "tolerancia" | "revisar";

/** Una reserva como se ve en el tablero, la lista y la hoja. */
export type BookingItem = {
  booking: Booking;
  status: ItemStatus;
  /** La frase del estado: "llegaron 18:05", "pasó la tolerancia · 18:15", "revisar mesa: la mesa 5 está inactiva". */
  text: string;
  /** Hora en que vence la tolerancia, si ya pasó (para subir "No vino" en la hoja). */
  grace: string | null;
  conflict: string | null;
};

/** Hora + tolerancia_min, en HH:mm. */
export const graceEnd = (r: Pick<Booking, "date" | "time">, graceMin: number) => chaltenTime(addMinutes(instant(r.date, r.time), graceMin));

export function itemOf(r: Booking, snap: Snapshot, now: Date, graceMin: number): BookingItem {
  const conflict = conflictOf(r, snap);
  const expires = addMinutes(instant(r.date, r.time), graceMin);
  const passed = r.status === "confirmada" && !r.arrivedAt && !r.releasedAt && now.getTime() > expires.getTime();
  const grace = passed ? chaltenTime(expires) : null;
  let status: ItemStatus = "confirmada";
  let text = r.status === "cancelada" ? "cancelada" : r.status === "no_vino" ? "no vino" : "confirmada";
  if (r.status === "confirmada") {
    if (conflict) [status, text] = ["revisar", `revisar mesa: ${conflict}`];
    else if (r.releasedAt) [status, text] = ["liberada", `liberada ${timeOf(r.releasedAt)}`];
    else if (r.arrivedAt) [status, text] = ["llegaron", `llegaron ${timeOf(r.arrivedAt)}`];
    else if (grace) [status, text] = ["tolerancia", `pasó la tolerancia · ${grace}`];
  }
  return { booking: r, status, text, grace, conflict };
}

/** Nombre accesible del botón de una reserva: "Mesa 1, Dupont, 2 personas, 18:00, pasó la tolerancia a las 18:15". */
export function accessibleName(item: BookingItem, table?: string): string {
  const r = item.booking;
  const status = item.status === "tolerancia" ? `pasó la tolerancia a las ${item.grace}` : item.text;
  return [table, r.name, partySizeText(r.partySize), r.time, status].filter(Boolean).join(", ");
}

export type BoardCell =
  | { type: "libre"; from: number; span: number; text: string }
  | { type: "reservas"; from: number; span: number; items: BookingItem[] }
  | { type: "compartida"; from: number; span: number; taken: number; max: number; items: BookingItem[] };

export type BoardRow = { table: Table; cells: BoardCell[] };

export type Summary = { bookings: number; partySize: number; free: { time: string; tables: number }[] };

export type ListGroup = { time: string; items: (BookingItem & { table: string })[]; free: string[] };

export type BoardDay = {
  date: string;
  times: string[];
  rows: BoardRow[];
  noTable: BookingItem[];
  summary: Summary;
  groups: ListGroup[];
  review: BookingItem[];
  dropped: BookingItem[];
};

export type DayContext = { date: string; schedules: Schedule[]; snapshot: Snapshot; config: Pick<Config, "tolerancia_min">; now: Date };

/** Horas de Horarios de ese día, más las de reservas cargadas a otra hora (para que ninguna quede afuera). */
export function boardTimes(date: string, schedules: Schedule[], bookings: Booking[]): string[] {
  const base = arrivalTimes(schedules, weekday(date));
  const extra = bookings.filter((r) => r.date === date && r.status === "confirmada").map((r) => r.time);
  return [...new Set([...base, ...extra])].sort();
}

/** Desde qué columna hasta cuál se ve una reserva: desde su hora hasta el final, o hasta que se libera. */
function range(r: Booking, times: string[]): [number, number] {
  let from = times.findIndex((h) => h >= r.time);
  if (from < 0) from = times.length - 1;
  let to = from;
  for (let j = from; j < times.length; j++) if (occupies(r, r.date, times[j])) to = j;
  return [from, to];
}

function ownRow(table: Table, items: BookingItem[], times: string[]): BoardCell[] {
  const groups: { from: number; to: number; items: BookingItem[] }[] = [];
  for (const it of [...items].sort((a, b) => a.booking.time.localeCompare(b.booking.time))) {
    const [from, to] = range(it.booking, times);
    const last = groups[groups.length - 1];
    // Dos reservas que se pisan van en la misma celda (las dos dicen "revisar mesa").
    if (last && from <= last.to) {
      last.to = Math.max(last.to, to);
      last.items.push(it);
    } else groups.push({ from, to, items: [it] });
  }
  const cells: BoardCell[] = [];
  let col = 0;
  for (let g = 0; g <= groups.length; g++) {
    const nextBooking = groups[g];
    const end = nextBooking ? nextBooking.from : times.length;
    if (end > col) {
      const next = nextBooking?.items.find((i) => !i.booking.releasedAt);
      cells.push({ type: "libre", from: col, span: end - col, text: next ? `libre hasta las ${shortTime(next.booking.time)}` : "libre" });
    }
    if (nextBooking) {
      cells.push({ type: "reservas", from: nextBooking.from, span: nextBooking.to - nextBooking.from + 1, items: nextBooking.items });
      col = nextBooking.to + 1;
    }
  }
  return cells;
}

/** Lugares ocupados de una compartida: el máximo de la noche. */
const sharedTaken = (m: Table, date: string, times: string[], bookings: Booking[]) =>
  Math.max(0, ...times.map((h) => m.maxPartySize - freeSeats(m, date, h, bookings)));

/** Todo lo de Hoy para una fecha: tablero, "Sin mesa · revisar", resumen, lista, para revisar y bajas. */
export function buildDay({ date, schedules, snapshot, config, now }: DayContext): BoardDay {
  const dayBookings = snapshot.bookings.filter((r) => r.date === date);
  const confirmed = dayBookings.filter((r) => r.status === "confirmada");
  const times = boardTimes(date, schedules, snapshot.bookings);
  const item = (r: Booking) => itemOf(r, snapshot, now, config.tolerancia_min);
  const items = new Map(confirmed.map((r) => [r.id, item(r)]));
  const active = snapshot.tables.filter((m) => m.active).sort((a, b) => a.order - b.order || a.id.localeCompare(b.id));

  const rows: BoardRow[] = active.map((table) => {
    const onTable = confirmed.filter((r) => tableIdsOf(r).includes(table.id)).map((r) => items.get(r.id) as BookingItem);
    if (!times.length) return { table, cells: [] };
    if (table.shared) {
      return {
        table,
        cells: onTable.length
          ? [{ type: "compartida", from: 0, span: times.length, taken: sharedTaken(table, date, times, confirmed), max: table.maxPartySize, items: onTable }]
          : [{ type: "libre", from: 0, span: times.length, text: `libre · ${table.maxPartySize} lugares` }],
      };
    }
    return { table, cells: ownRow(table, onTable, times) };
  });

  const noTable = confirmed.filter((r) => noValidTable(r, snapshot.tables)).map((r) => items.get(r.id) as BookingItem);
  const review = confirmed.map((r) => items.get(r.id) as BookingItem).filter((i) => i.conflict);

  const summary: Summary = {
    bookings: confirmed.length,
    partySize: confirmed.reduce((s, r) => s + r.partySize, 0),
    free: times.map((time) => ({ time, tables: active.filter((m) => freeSeats(m, date, time, confirmed) > 0).length })),
  };

  const tableText = (r: Booking) => {
    const ids = tableIdsOf(r);
    const shared = ids.length === 1 ? active.find((m) => m.id === ids[0] && m.shared) : undefined;
    return shared ? `${tablesText(r)} · ${sharedTaken(shared, date, times, confirmed)} de ${shared.maxPartySize} lugares` : tablesText(r);
  };
  const groups: ListGroup[] = times.map((time) => ({
    time,
    items: confirmed
      .filter((r) => r.time === time)
      .sort((a, b) => a.name.localeCompare(b.name))
      .map((r) => ({ ...(items.get(r.id) as BookingItem), table: tableText(r) })),
    free: active
      .filter((m) => freeSeats(m, date, time, confirmed) > 0)
      .map((m) => {
        if (m.shared) return `mesa ${m.id} (${freeSeats(m, date, time, confirmed)} lugares)`;
        const to = freeUntil(m, date, confirmed);
        return to && to > time ? `mesa ${m.id} (hasta las ${shortTime(to)})` : `mesa ${m.id}`;
      }),
  }));

  const dropped = dayBookings.filter((r) => r.status !== "confirmada").sort((a, b) => a.time.localeCompare(b.time)).map(item);
  return { date, times, rows, noTable, summary, groups, review, dropped };
}

// ── Semana (AD-19) ───────────────────────────────────────────────────────────────────────────────────────

export type ClosedTimes = { id: string; text: string; reason?: string };
export type WeekDay = {
  date: string;
  status: "abierto" | "cerrado" | "parcial" | "no_abre";
  reason?: string;
  closedTimes: ClosedTimes[];
  /** Reservas confirmadas del día (para la confirmación de cierre). */
  bookings: Booking[];
};

/** "cerrado de 18 a 19", "cerrado desde las 19", "cerrado hasta las 19". */
export function closedTimesText(b: Pick<Closure, "fromTime" | "toTime">): string {
  if (b.fromTime && b.toTime) return `cerrado de ${shortTime(b.fromTime)} a ${shortTime(b.toTime)}`;
  if (b.fromTime) return `cerrado desde las ${shortTime(b.fromTime)}`;
  return `cerrado hasta las ${shortTime(b.toTime ?? "")}`;
}

/**
 * Los próximos `dias_reserva_max` días: abierto, cerrado (un bloqueo activo de día entero), parcial (horas
 * cerradas) o no abre en la planilla (sin Horarios ese día de la semana, sin interruptor).
 */
export function buildWeek(schedules: Schedule[], snap: Snapshot, config: Pick<Config, "dias_reserva_max">, now: Date): WeekDay[] {
  const today = chaltenDate(now);
  return dateRange(today, addDays(today, config.dias_reserva_max)).map((date) => {
    const bookings = snap.bookings.filter((r) => r.date === date && r.status === "confirmada").sort((a, b) => a.time.localeCompare(b.time));
    const active = snap.closures.filter((b) => b.status === "activo" && b.from <= date && date <= b.to);
    const integer = active.find((b) => !b.fromTime && !b.toTime);
    const closedTimes = active.filter((b) => b.fromTime || b.toTime).map((b) => ({ id: b.id, text: closedTimesText(b), reason: b.reason }));
    if (!arrivalTimes(schedules, weekday(date)).length) return { date, status: "no_abre", closedTimes: [], bookings };
    if (integer) return { date, status: "cerrado", reason: integer.reason, closedTimes, bookings };
    if (closedTimes.length) return { date, status: "parcial", closedTimes, bookings };
    return { date, status: "abierto", closedTimes: [], bookings };
  });
}

// ── Avisos ───────────────────────────────────────────────────────────────────────────────────────────────

export type NoticeSections = {
  emails: Booking[];
  closed: Booking[];
  review: BookingItem[];
  /** `clave`: `${hoja}-${fila}-${error}`, estable para listas. */
  problems: { text: string; key: string }[];
  newBookings: Booking[];
  cancellations: Booking[];
};

const DAY_MS = 24 * 60 * 60 * 1000;
const inLast24h = (iso: string | undefined, now: Date) => {
  const t = Date.parse(iso ?? "");
  return !Number.isNaN(t) && now.getTime() - t <= DAY_MS && t <= now.getTime() + 60_000;
};

/** "Mesas, fila 9: falta max_personas" y el aviso de AD-4 si `max_personas_reserva` no coincide con la mayor mesa web. */
export function problemTexts(problems: RowProblem[], tables: Table[], config: Pick<Config, "max_personas_reserva">): { text: string; key: string }[] {
  const list = problems.map((p) => ({ text: p.row <= 1 ? `${p.sheet}, encabezado: ${p.error}` : `${p.sheet}, fila ${p.row}: ${p.error}`, key: `${p.sheet}-${p.row}-${p.error}` }));
  const largest = Math.max(0, ...tables.filter((m) => m.active && m.web).map((m) => m.maxPartySize));
  if (largest && largest !== config.max_personas_reserva) {
    list.push({ text: `Config: max_personas_reserva es ${config.max_personas_reserva} y la mesa web más grande es para ${largest}`, key: "Config-0-max_personas_reserva" });
  }
  return list;
}

/** Las secciones de Avisos, en su orden. Todo es derivado: lo único que se escribe es "Ya le avisé". */
export function buildNotices(snap: Snapshot & { problems: RowProblem[] }, config: Pick<Config, "tolerancia_min" | "max_personas_reserva">, now: Date): NoticeSections {
  const today = chaltenDate(now);
  const upcoming = snap.bookings.filter((r) => r.status === "confirmada" && r.date >= today);
  return {
    emails: snap.bookings.filter((r) => r.noticeError).sort((a, b) => b.updatedAt.localeCompare(a.updatedAt)),
    closed: upcoming.filter((r) => isClosed(snap.closures, r.date, r.time)).sort((a, b) => (a.date + a.time).localeCompare(b.date + b.time)),
    review: upcoming.map((r) => itemOf(r, snap, now, config.tolerancia_min)).filter((i) => i.conflict),
    problems: problemTexts(snap.problems, snap.tables, config),
    newBookings: snap.bookings.filter((r) => inLast24h(r.createdAt, now)).sort((a, b) => b.createdAt.localeCompare(a.createdAt)),
    cancellations: snap.bookings.filter((r) => r.status === "cancelada" && inLast24h(r.updatedAt, now)).sort((a, b) => b.updatedAt.localeCompare(a.updatedAt)),
  };
}

/** El punto de la barra en Avisos: alguna de las cuatro primeras secciones tiene algo. */
export const hasNotices = (a: NoticeSections) => a.emails.length + a.closed.length + a.review.length + a.problems.length > 0;

/** ¿Algún bloqueo activo cubre la reserva? (AD-7: sin recordatorio; en Avisos con WhatsApp de día cerrado). */
export const onClosedDay = (r: Booking, closures: Closure[]) => closures.some((b) => closureCovers(b, r.date, r.time));
