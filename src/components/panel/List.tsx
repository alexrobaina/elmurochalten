"use client";
// Lista del día (EXPERIENCE.md): el equivalente completo del tablero, con las mismas acciones. Arriba las
// reservas para revisar, un grupo por horario con las mesas libres al final, y abajo, plegadas, "Canceladas y
// no vinieron" con su acción para volver atrás.
import { partySizeText, type BoardDay, type BookingItem } from "@/features/bookings/board";

const listId = (prefix: string, bookingId: string) => `lista-${prefix}-${bookingId}`;

function ListRow({ item, table, prefix, onOpen }: { item: BookingItem; table: string; prefix: string; onOpen: (i: BookingItem, backTo: string) => void }) {
  const r = item.booking;
  const id = listId(prefix, r.id);
  return (
    <li>
      <button type="button" id={id} className={`pn-item pn-item-${item.status}`} onClick={() => onOpen(item, id)}>
        <span className="pn-item-nombre">
          {r.name} · {partySizeText(r.partySize)}
        </span>
        <span className="pn-item-detalle">
          {r.time} · {table} · <span className="pn-item-estado">{item.text}</span>
        </span>
      </button>
    </li>
  );
}

export function List({ day, onOpen }: { day: BoardDay; onOpen: (i: BookingItem, backTo: string) => void }) {
  const isEmpty = !day.summary.bookings;
  return (
    <section className="pn-lista" id="lista" aria-labelledby="lista-titulo" tabIndex={-1}>
      <h2 id="lista-titulo" className="pn-etiqueta">
        lista del día
      </h2>
      {day.review.length ? (
        <div className="pn-grupo pn-grupo-revisar">
          <h3>Para revisar</h3>
          <ul>
            {day.review.map((i) => (
              <ListRow key={i.booking.id} item={i} prefix="revisar" table={i.booking.tableId ? `mesa ${i.booking.tableId}` : "sin mesa"} onOpen={onOpen} />
            ))}
          </ul>
        </div>
      ) : null}
      {isEmpty ? <p className="pn-vacio">Sin reservas por ahora.</p> : null}
      {day.groups.map((g) => (
        <div className="pn-grupo" key={g.time}>
          <h3>{g.time}</h3>
          {g.items.length ? (
            <ul>
              {g.items.map((i) => (
                <ListRow key={i.booking.id} item={i} prefix="hora" table={i.table} onOpen={onOpen} />
              ))}
            </ul>
          ) : null}
          <p className="pn-libres">{g.free.length ? `Libres a las ${g.time.replace(/:00$/, "")}: ${g.free.join(", ")}` : `Sin mesas libres a las ${g.time.replace(/:00$/, "")}`}</p>
        </div>
      ))}
      {day.dropped.length ? (
        <details className="pn-bajas">
          <summary>Canceladas y no vinieron ({day.dropped.length})</summary>
          <ul>
            {day.dropped.map((i) => (
              <ListRow key={i.booking.id} item={i} prefix="bajas" table={i.booking.tableId ? `mesa ${i.booking.tableId}` : "sin mesa"} onOpen={onOpen} />
            ))}
          </ul>
        </details>
      ) : null}
    </section>
  );
}
