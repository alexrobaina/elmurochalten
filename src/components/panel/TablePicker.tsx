"use client";
// Selector de mesas (Nueva, Editar, Cambiar mesa): cada mesa con sus lugares libres a esa hora y su "libre hasta
// las HH", calculados con las funciones de cupo de la web (tables.ts) y los datos de la página. Se puede elegir
// una o varias; "Forzar" permite una mesa ocupada o varias juntas (la reserva queda forzada). Lo que decide es
// el servidor, bajo el candado.
import { libreHasta, lugaresLibres } from "@/features/bookings/tables";
import { capacidad, capacidadLarga, horaCorta } from "@/features/bookings/board";
import type { Snapshot } from "@/features/bookings/types";

export function estadoMesa(m: Snapshot["mesas"][number], fecha: string, hora: string, personas: number, snap: Snapshot): { texto: string; sirve: boolean } {
  const libres = lugaresLibres(m, fecha, hora, snap.reservas);
  const confirmadas = snap.reservas.filter((r) => r.estado === "confirmada");
  if (m.compartida) return { texto: `${libres} de ${m.maxPersonas} lugares libres`, sirve: libres >= personas && personas <= m.maxPersonas };
  if (!libres) return { texto: `ocupada a las ${horaCorta(hora)}`, sirve: false };
  const hasta = libreHasta(m, fecha, confirmadas);
  const texto = hasta && hasta > hora ? `libre hasta las ${horaCorta(hasta)}` : "libre";
  return { texto: personas < m.minPersonas || personas > m.maxPersonas ? `${texto} · no es para ${personas}` : texto, sirve: personas >= m.minPersonas && personas <= m.maxPersonas };
}

export function SelectorMesas({
  fecha,
  hora,
  personas,
  snap,
  elegidas,
  onCambiar,
  idLeyenda,
}: {
  fecha: string;
  hora: string;
  personas: number;
  snap: Snapshot;
  elegidas: string[];
  onCambiar: (ids: string[]) => void;
  idLeyenda: string;
}) {
  const mesas = snap.mesas.filter((m) => m.activo).sort((a, b) => a.orden - b.orden);
  const alternar = (id: string) => onCambiar(elegidas.includes(id) ? elegidas.filter((x) => x !== id) : [...elegidas, id]);
  return (
    <ul className="pn-mesas" role="group" aria-labelledby={idLeyenda}>
      {mesas.map((m) => {
        const e = estadoMesa(m, fecha, hora, personas, snap);
        const elegida = elegidas.includes(m.id);
        return (
          <li key={m.id}>
            <button type="button" className="pn-mesa" data-sirve={e.sirve || undefined} aria-pressed={elegida} onClick={() => alternar(m.id)}>
              <span className="pn-mesa-nombre">
                Mesa {m.id}
                <span className="sr-only">, {capacidadLarga(m)}</span>
                <small aria-hidden="true">{capacidad(m)}</small>
              </span>
              <span className="pn-mesa-estado">
                {e.texto}
                {elegida ? <b className="pn-mesa-elegida"> · elegida</b> : null}
              </span>
            </button>
          </li>
        );
      })}
    </ul>
  );
}
