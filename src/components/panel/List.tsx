"use client";
// Lista del día (EXPERIENCE.md): el equivalente completo del tablero, con las mismas acciones. Arriba las
// reservas para revisar, un grupo por horario con las mesas libres al final, y abajo, plegadas, "Canceladas y
// no vinieron" con su acción para volver atrás.
import { partySizeText, type BoardDay, type BookingItem } from "@/features/bookings/board";

const listId = (prefix: string, bookingId: string) => `list-${prefix}-${bookingId}`;

function ListRow({ item, table, prefix, onOpen }: { item: BookingItem; table: string; prefix: string; onOpen: (i: BookingItem, backTo: string) => void }) {
  const r = item.booking;
  const id = listId(prefix, r.id);
  return (
    <li>
      <button type="button" id={id} className={`pn-item pn-item-${item.status}`} onClick={() => onOpen(item, id)}>
        <span className="pn-item-name">
          {r.name} · {partySizeText(r.partySize)}
        </span>
        <span className="pn-item-detail">
          {r.time} · {table} · <span className="pn-item-status">{item.text}</span>
        </span>
      </button>
    </li>
  );
}

export function List({ day, onOpen }: { day: BoardDay; onOpen: (i: BookingItem, backTo: string) => void }) {
  const isEmpty = !day.summary.bookings;
  return (
    <section className="pn-list" id="lista" aria-labelledby="list-title" tabIndex={-1}>
      <h2 id="list-title" className="pn-label">
        lista del día
      </h2>
      {day.review.length ? (
        <div className="pn-group pn-group-review">
          <h3>Para revisar</h3>
          <ul>
            {day.review.map((i) => (
              <ListRow key={i.booking.id} item={i} prefix="review" table={i.booking.tableId ? `mesa ${i.booking.tableId}` : "sin mesa"} onOpen={onOpen} />
            ))}
          </ul>
        </div>
      ) : null}
      {isEmpty ? <p className="pn-empty">Sin reservas por ahora.</p> : null}
      {day.groups.map((g) => (
        <div className="pn-group" key={g.time}>
          <h3>{g.time}</h3>
          {g.items.length ? (
            <ul>
              {g.items.map((i) => (
                <ListRow key={i.booking.id} item={i} prefix="time" table={i.table} onOpen={onOpen} />
              ))}
            </ul>
          ) : null}
          <p className="pn-free">{g.free.length ? `Libres a las ${g.time.replace(/:00$/, "")}: ${g.free.join(", ")}` : `Sin mesas libres a las ${g.time.replace(/:00$/, "")}`}</p>
        </div>
      ))}
      {day.dropped.length ? (
        <details className="pn-dropped">
          <summary>Canceladas y no vinieron ({day.dropped.length})</summary>
          <ul>
            {day.dropped.map((i) => (
              <ListRow key={i.booking.id} item={i} prefix="dropped" table={i.booking.tableId ? `mesa ${i.booking.tableId}` : "sin mesa"} onOpen={onOpen} />
            ))}
          </ul>
        </details>
      ) : null}
    </section>
  );
}
