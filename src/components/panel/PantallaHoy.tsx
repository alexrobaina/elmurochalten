"use client";
// Hoy (EXPERIENCE.md, Flujo 3): selector de día, resumen, tablero o lista (recordado en el dispositivo; por
// debajo de 360 px, la lista) y la hoja de la reserva tocada. La hoja guarda una copia de la reserva al abrirse:
// el refresco no cambia su contenido mientras está abierta.
import Link from "next/link";
import { useEffect, useState } from "react";
import type { Dia, ItemReserva } from "@/features/reservas/tablero";
import { HojaReserva, type VistaHoja } from "./HojaReserva";
import { Lista } from "./Lista";
import { Tablero } from "./Tablero";
import type { ContextoPanel } from "./tipos";

const CLAVE_MODO = "elmuro-panel-modo";
type Modo = "tablero" | "lista";

export function PantallaHoy({
  dia,
  contexto,
  titulo,
  dias,
}: {
  dia: Dia;
  contexto: ContextoPanel;
  titulo: string;
  dias: { ayer: string; hoy: string; manana: string; actual: "ayer" | "hoy" | "manana" | "otra" };
}) {
  const [modo, setModo] = useState<Modo | null>(null);
  const [hoja, setHoja] = useState<{ item: ItemReserva; vista: VistaHoja; volverA?: string; n: number } | null>(null);
  const [otra, setOtra] = useState(dias.actual === "otra");

  useEffect(() => {
    let guardado: string | null = null;
    try {
      guardado = localStorage.getItem(CLAVE_MODO);
    } catch {}
    // eslint-disable-next-line react-hooks/set-state-in-effect -- preferencia del dispositivo, después de hidratar
    if (guardado === "tablero" || guardado === "lista") setModo(guardado);
  }, []);

  const elegirModo = (m: Modo) => {
    setModo(m);
    try {
      localStorage.setItem(CLAVE_MODO, m);
    } catch {}
  };
  const abrir = (item: ItemReserva, volverA?: string, vista: VistaHoja = "acciones") => setHoja((h) => ({ item, vista, volverA, n: (h?.n ?? 0) + 1 }));

  const r = dia.resumen;
  const libres = r.libres.map((l) => l.mesas).join(" · ");
  const horas = r.libres.map((l) => l.hora.replace(/:00$/, "")).join(" · ");

  return (
    <div className="pn-hoy" data-modo={modo ?? "auto"}>
      <nav className="pn-dias" aria-label="Día">
        <Link href={`/panel?dia=${dias.ayer}`} aria-current={dias.actual === "ayer" ? "date" : undefined}>
          Ayer
        </Link>
        <Link href="/panel" aria-current={dias.actual === "hoy" ? "date" : undefined}>
          Hoy
        </Link>
        <Link href={`/panel?dia=${dias.manana}`} aria-current={dias.actual === "manana" ? "date" : undefined}>
          Mañana
        </Link>
        <button type="button" aria-expanded={otra} aria-controls="otra-fecha" aria-current={dias.actual === "otra" ? "date" : undefined} onClick={() => setOtra((v) => !v)}>
          Otra fecha
        </button>
      </nav>
      {otra ? (
        <form id="otra-fecha" className="pn-otra-fecha" action="/panel">
          <label htmlFor="otra-fecha-dia">Día</label>
          <input id="otra-fecha-dia" type="date" name="dia" defaultValue={dia.fecha} required />
          <button type="submit" className="pn-boton pn-boton-claro">
            Ver
          </button>
        </form>
      ) : null}

      <dl className="pn-resumen">
        <div>
          <dt>reservas</dt>
          <dd>{r.reservas}</dd>
        </div>
        <div>
          <dt>personas</dt>
          <dd>{r.personas}</dd>
        </div>
        {r.libres.length ? (
          <div className="pn-resumen-libres">
            <dt>
              mesas libres a las {horas}
            </dt>
            <dd>{libres}</dd>
          </div>
        ) : null}
      </dl>

      <div className="pn-vista">
        <a className="pn-salto" href="#lista">
          Ir a la lista
        </a>
        <div className="pn-modos" role="group" aria-label="Ver como">
          <button type="button" aria-pressed={modo === "tablero"} onClick={() => elegirModo("tablero")}>
            Tablero
          </button>
          <button type="button" aria-pressed={modo === "lista"} onClick={() => elegirModo("lista")}>
            Lista
          </button>
        </div>
      </div>

      <div className="pn-zona-tablero">
        {!r.reservas ? <p className="pn-vacio">Sin reservas por ahora.</p> : null}
        <Tablero dia={dia} titulo={titulo} onAbrir={(i, v) => abrir(i, v)} />
      </div>
      <Lista dia={dia} onAbrir={(i, v) => abrir(i, v)} />

      {hoja ? (
        <HojaReserva
          key={hoja.n}
          item={hoja.item}
          vistaInicial={hoja.vista}
          volverA={hoja.volverA}
          contexto={contexto}
          onCerrar={() => setHoja(null)}
          abrir={(item, vista) => abrir(item, hoja.volverA, vista)}
        />
      ) : null}
    </div>
  );
}
