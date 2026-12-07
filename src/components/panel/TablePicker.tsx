"use client";
// Selector de mesas (Nueva, Editar, Cambiar mesa): cada mesa con sus lugares libres a esa hora y su "libre hasta
// las HH", calculados con las funciones de cupo de la web (tables.ts) y los datos de la página. Se puede elegir
// una o varias; "Forzar" permite una mesa ocupada o varias juntas (la reserva queda forzada). Lo que decide es
// el servidor, bajo el candado.
import { freeUntil, freeSeats } from "@/features/bookings/tables";
import { capacity, capacityLong, shortTime } from "@/features/bookings/board";
import type { Snapshot } from "@/features/bookings/types";

export function tableStatus(m: Snapshot["tables"][number], date: string, time: string, partySize: number, snap: Snapshot): { text: string; serves: boolean } {
  const free = freeSeats(m, date, time, snap.bookings);
  const confirmed = snap.bookings.filter((r) => r.status === "confirmada");
  if (m.shared) return { text: `${free} de ${m.maxPartySize} lugares libres`, serves: free >= partySize && partySize <= m.maxPartySize };
  if (!free) return { text: `ocupada a las ${shortTime(time)}`, serves: false };
  const to = freeUntil(m, date, confirmed);
  const text = to && to > time ? `libre hasta las ${shortTime(to)}` : "libre";
  return { text: partySize < m.minPartySize || partySize > m.maxPartySize ? `${text} · no es para ${partySize}` : text, serves: partySize >= m.minPartySize && partySize <= m.maxPartySize };
}

export function TablePicker({
  date,
  time,
  partySize,
  snap,
  chosen,
  onChange,
  legendId,
}: {
  date: string;
  time: string;
  partySize: number;
  snap: Snapshot;
  chosen: string[];
  onChange: (ids: string[]) => void;
  legendId: string;
}) {
  const tables = snap.tables.filter((m) => m.active).sort((a, b) => a.order - b.order);
  const toggle = (id: string) => onChange(chosen.includes(id) ? chosen.filter((x) => x !== id) : [...chosen, id]);
  return (
    <ul className="pn-tables" role="group" aria-labelledby={legendId}>
      {tables.map((m) => {
        const e = tableStatus(m, date, time, partySize, snap);
        const isChosen = chosen.includes(m.id);
        return (
          <li key={m.id}>
            <button type="button" className="pn-table" data-serves={e.serves || undefined} aria-pressed={isChosen} onClick={() => toggle(m.id)}>
              <span className="pn-table-name">
                Mesa {m.id}
                <span className="sr-only">, {capacityLong(m)}</span>
                <small aria-hidden="true">{capacity(m)}</small>
              </span>
              <span className="pn-table-status">
                {e.text}
                {isChosen ? <b className="pn-table-chosen"> · elegida</b> : null}
              </span>
            </button>
          </li>
        );
      })}
    </ul>
  );
}
