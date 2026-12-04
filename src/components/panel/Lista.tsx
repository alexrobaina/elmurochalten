"use client";
// Lista del día (EXPERIENCE.md): el equivalente completo del tablero, con las mismas acciones. Arriba las
// reservas para revisar, un grupo por horario con las mesas libres al final, y abajo, plegadas, "Canceladas y
// no vinieron" con su acción para volver atrás.
import { personasTexto, type Dia, type ItemReserva } from "@/features/reservas/tablero";

const idLista = (prefijo: string, reservaId: string) => `lista-${prefijo}-${reservaId}`;

function Fila({ item, mesa, prefijo, onAbrir }: { item: ItemReserva; mesa: string; prefijo: string; onAbrir: (i: ItemReserva, volverA: string) => void }) {
  const r = item.reserva;
  const id = idLista(prefijo, r.id);
  return (
    <li>
      <button type="button" id={id} className={`pn-item pn-item-${item.estado}`} onClick={() => onAbrir(item, id)}>
        <span className="pn-item-nombre">
          {r.nombre} · {personasTexto(r.personas)}
        </span>
        <span className="pn-item-detalle">
          {r.hora} · {mesa} · <span className="pn-item-estado">{item.texto}</span>
        </span>
      </button>
    </li>
  );
}

export function Lista({ dia, onAbrir }: { dia: Dia; onAbrir: (i: ItemReserva, volverA: string) => void }) {
  const vacio = !dia.resumen.reservas;
  return (
    <section className="pn-lista" id="lista" aria-labelledby="lista-titulo" tabIndex={-1}>
      <h2 id="lista-titulo" className="pn-etiqueta">
        lista del día
      </h2>
      {dia.revisar.length ? (
        <div className="pn-grupo pn-grupo-revisar">
          <h3>Para revisar</h3>
          <ul>
            {dia.revisar.map((i) => (
              <Fila key={i.reserva.id} item={i} prefijo="revisar" mesa={i.reserva.mesaId ? `mesa ${i.reserva.mesaId}` : "sin mesa"} onAbrir={onAbrir} />
            ))}
          </ul>
        </div>
      ) : null}
      {vacio ? <p className="pn-vacio">Sin reservas por ahora.</p> : null}
      {dia.grupos.map((g) => (
        <div className="pn-grupo" key={g.hora}>
          <h3>{g.hora}</h3>
          {g.items.length ? (
            <ul>
              {g.items.map((i) => (
                <Fila key={i.reserva.id} item={i} prefijo="hora" mesa={i.mesa} onAbrir={onAbrir} />
              ))}
            </ul>
          ) : null}
          <p className="pn-libres">{g.libres.length ? `Libres a las ${g.hora.replace(/:00$/, "")}: ${g.libres.join(", ")}` : `Sin mesas libres a las ${g.hora.replace(/:00$/, "")}`}</p>
        </div>
      ))}
      {dia.bajas.length ? (
        <details className="pn-bajas">
          <summary>Canceladas y no vinieron ({dia.bajas.length})</summary>
          <ul>
            {dia.bajas.map((i) => (
              <Fila key={i.reserva.id} item={i} prefijo="bajas" mesa={i.reserva.mesaId ? `mesa ${i.reserva.mesaId}` : "sin mesa"} onAbrir={onAbrir} />
            ))}
          </ul>
        </details>
      ) : null}
    </section>
  );
}
