"use client";
// Tablero de Hoy (EXPERIENCE.md): un <table> real, con <caption>, una columna por hora de Horarios y una fila por
// mesa activa. Una reserva es un <td colspan> desde su hora hasta el final o hasta que se libera. La columna de
// mesas queda fija al deslizar. Las celdas tienen ids estables para devolverles el foco al cerrar la hoja.
import { capacidad, capacidadLarga, nombreAccesible, type Dia, type ItemReserva } from "@/features/reservas/tablero";

export const idCelda = (reservaId: string, mesa: string) => `celda-${reservaId}-${mesa.replace(/\W/g, "")}`;

function BotonReserva({ item, mesa, conHora, onAbrir }: { item: ItemReserva; mesa: string; conHora: boolean; onAbrir: (i: ItemReserva, volverA: string) => void }) {
  const r = item.reserva;
  const id = idCelda(r.id, mesa);
  return (
    <button type="button" id={id} className={`pn-celda pn-celda-${item.estado}`} aria-label={nombreAccesible(item, `Mesa ${mesa}`)} onClick={() => onAbrir(item, id)}>
      <b>
        {r.nombre} · {r.personas}
        {conHora ? ` · ${r.hora}` : ""}
      </b>
      <small>{conHora ? item.texto : item.estado === "confirmada" ? r.hora : item.texto}</small>
    </button>
  );
}

export function Tablero({ dia, titulo, onAbrir }: { dia: Dia; titulo: string; onAbrir: (i: ItemReserva, volverA: string) => void }) {
  if (!dia.horas.length) return <p className="pn-vacio">Ese día no tiene horarios en la planilla.</p>;
  return (
    <div className="pn-tablero-scroll">
      <table className="pn-tablero" style={{ "--cols": dia.horas.length } as React.CSSProperties}>
        <caption className="sr-only">Mesas del {titulo}</caption>
        <thead>
          <tr>
            <td />
            {dia.horas.map((h) => (
              <th key={h} scope="col">
                {h}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {dia.filas.map(({ mesa, celdas }) => (
            <tr key={mesa.id}>
              <th scope="row">
                Mesa {mesa.id}
                <span className="sr-only">, {capacidadLarga(mesa)}</span>
                <small aria-hidden="true">{capacidad(mesa)}</small>
              </th>
              {celdas.map((c) => (
                <td key={c.desde} colSpan={c.span}>
                  {c.tipo === "libre" ? (
                    <div className="pn-celda pn-celda-libre">{c.texto}</div>
                  ) : c.tipo === "compartida" ? (
                    <div className="pn-celda pn-celda-compartida">
                      <b>
                        {c.ocupados} de {c.max} lugares
                      </b>
                      <div className="pn-compartida-nombres">
                        {c.items.map((i) => (
                          <button key={i.reserva.id} type="button" id={idCelda(i.reserva.id, mesa.id)} aria-label={nombreAccesible(i, `Mesa ${mesa.id}, compartida`)} onClick={() => onAbrir(i, idCelda(i.reserva.id, mesa.id))}>
                            {i.reserva.nombre} {i.reserva.personas} · {i.reserva.hora}
                            {i.estado !== "confirmada" ? <small> · {i.texto}</small> : null}
                          </button>
                        ))}
                      </div>
                    </div>
                  ) : (
                    <div className={c.items.length > 1 ? "pn-celda-varias" : "pn-celda-una"}>
                      {c.items.map((i) => (
                        <BotonReserva key={i.reserva.id} item={i} mesa={mesa.id} conHora={c.span > 1 || c.items.length > 1} onAbrir={onAbrir} />
                      ))}
                    </div>
                  )}
                </td>
              ))}
            </tr>
          ))}
          {dia.sinMesa.length ? (
            <tr className="pn-fila-sin-mesa">
              <th scope="row">
                Sin mesa
                <small>revisar</small>
              </th>
              <td colSpan={dia.horas.length}>
                <div className="pn-celda-varias">
                  {dia.sinMesa.map((i) => (
                    <BotonReserva key={i.reserva.id} item={i} mesa={i.reserva.mesaId || "sin"} conHora onAbrir={onAbrir} />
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
