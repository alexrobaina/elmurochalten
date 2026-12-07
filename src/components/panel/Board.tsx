"use client";
// Tablero de Hoy (EXPERIENCE.md): un <table> real, con <caption>, una columna por hora de Horarios y una fila por
// mesa activa. Una reserva es un <td colspan> desde su hora hasta el final o hasta que se libera. La columna de
// mesas queda fija al deslizar. Las celdas tienen ids estables para devolverles el foco al cerrar la hoja.
import { capacity, capacityLong, accessibleName, type BoardDay, type BookingItem } from "@/features/bookings/board";

export const cellId = (bookingId: string, table: string) => `cell-${bookingId}-${table.replace(/\W/g, "")}`;

function BookingButton({ item, table, withTime, onOpen }: { item: BookingItem; table: string; withTime: boolean; onOpen: (i: BookingItem, backTo: string) => void }) {
  const r = item.booking;
  const id = cellId(r.id, table);
  return (
    <button type="button" id={id} className={`pn-cell pn-cell-${item.status}`} aria-label={accessibleName(item, `Mesa ${table}`)} onClick={() => onOpen(item, id)}>
      <b>
        {r.name} · {r.partySize}
        {withTime ? ` · ${r.time}` : ""}
      </b>
      <small>{withTime ? item.text : item.status === "confirmed" ? r.time : item.text}</small>
    </button>
  );
}

export function Board({ day, title, onOpen }: { day: BoardDay; title: string; onOpen: (i: BookingItem, backTo: string) => void }) {
  if (!day.times.length) return <p className="pn-empty">Ese día no tiene horarios en la planilla.</p>;
  return (
    <div className="pn-board-scroll">
      <table className="pn-board" style={{ "--cols": day.times.length } as React.CSSProperties}>
        <caption className="sr-only">Mesas del {title}</caption>
        <thead>
          <tr>
            <td />
            {day.times.map((h) => (
              <th key={h} scope="col">
                {h}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {day.rows.map(({ table, cells }) => (
            <tr key={table.id}>
              <th scope="row">
                Mesa {table.id}
                <span className="sr-only">, {capacityLong(table)}</span>
                <small aria-hidden="true">{capacity(table)}</small>
              </th>
              {cells.map((c) => (
                <td key={c.from} colSpan={c.span}>
                  {c.type === "free" ? (
                    <div className="pn-cell pn-cell-free">{c.text}</div>
                  ) : c.type === "shared" ? (
                    <div className="pn-cell pn-cell-shared">
                      <b>
                        {c.taken} de {c.max} lugares
                      </b>
                      <div className="pn-shared-names">
                        {c.items.map((i) => (
                          <button key={i.booking.id} type="button" id={cellId(i.booking.id, table.id)} aria-label={accessibleName(i, `Mesa ${table.id}, compartida`)} onClick={() => onOpen(i, cellId(i.booking.id, table.id))}>
                            {i.booking.name} {i.booking.partySize} · {i.booking.time}
                            {i.status !== "confirmed" ? <small> · {i.text}</small> : null}
                          </button>
                        ))}
                      </div>
                    </div>
                  ) : (
                    <div className={c.items.length > 1 ? "pn-cell-several" : "pn-cell-single"}>
                      {c.items.map((i) => (
                        <BookingButton key={i.booking.id} item={i} table={table.id} withTime={c.span > 1 || c.items.length > 1} onOpen={onOpen} />
                      ))}
                    </div>
                  )}
                </td>
              ))}
            </tr>
          ))}
          {day.noTable.length ? (
            <tr className="pn-row-no-table">
              <th scope="row">
                Sin mesa
                <small>revisar</small>
              </th>
              <td colSpan={day.times.length}>
                <div className="pn-cell-several">
                  {day.noTable.map((i) => (
                    <BookingButton key={i.booking.id} item={i} table={i.booking.tableId || "sin"} withTime onOpen={onOpen} />
                  ))}
                </div>
              </td>
            </tr>
          ) : null}
        </tbody>
      </table>
    </div>
  );
}
