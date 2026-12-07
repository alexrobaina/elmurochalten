"use client";
// Hoy (EXPERIENCE.md, Flujo 3): selector de día, resumen, tablero o lista (recordado en el dispositivo; por
// debajo de 360 px, la lista) y la hoja de la reserva tocada. La hoja guarda una copia de la reserva al abrirse:
// el refresco no cambia su contenido mientras está abierta.
import Link from "next/link";
import { useEffect, useState } from "react";
import type { BoardDay, BookingItem } from "@/features/bookings/board";
import { BookingSheet, type SheetView } from "./BookingSheet";
import { List } from "./List";
import { Board } from "./Board";
import type { PanelContext } from "./types";

const MODE_KEY = "elmuro-panel-modo";
type Mode = "tablero" | "lista";

export function TodayScreen({
  day,
  context,
  title,
  days,
}: {
  day: BoardDay;
  context: PanelContext;
  title: string;
  days: { yesterday: string; today: string; tomorrow: string; current: "yesterday" | "today" | "tomorrow" | "other" };
}) {
  const [mode, setMode] = useState<Mode | null>(null);
  const [sheet, setSheet] = useState<{ item: BookingItem; view: SheetView; backTo?: string; n: number } | null>(null);
  const [other, setOther] = useState(days.current === "other");

  useEffect(() => {
    let saved: string | null = null;
    try {
      saved = localStorage.getItem(MODE_KEY);
    } catch {}
    // eslint-disable-next-line react-hooks/set-state-in-effect -- preferencia del dispositivo, después de hidratar
    if (saved === "tablero" || saved === "lista") setMode(saved);
  }, []);

  const chooseMode = (m: Mode) => {
    setMode(m);
    try {
      localStorage.setItem(MODE_KEY, m);
    } catch {}
  };
  const open = (item: BookingItem, backTo?: string, view: SheetView = "actions") => setSheet((h) => ({ item, view, backTo, n: (h?.n ?? 0) + 1 }));

  const r = day.summary;
  const free = r.free.map((l) => l.tables).join(" · ");
  const times = r.free.map((l) => l.time.replace(/:00$/, "")).join(" · ");

  return (
    <div className="pn-today" data-mode={mode ?? "auto"}>
      <nav className="pn-days" aria-label="Día">
        <Link href={`/panel?dia=${days.yesterday}`} aria-current={days.current === "yesterday" ? "date" : undefined}>
          Ayer
        </Link>
        <Link href="/panel" aria-current={days.current === "today" ? "date" : undefined}>
          Hoy
        </Link>
        <Link href={`/panel?dia=${days.tomorrow}`} aria-current={days.current === "tomorrow" ? "date" : undefined}>
          Mañana
        </Link>
        <button type="button" aria-expanded={other} aria-controls="other-date" aria-current={days.current === "other" ? "date" : undefined} onClick={() => setOther((v) => !v)}>
          Otra fecha
        </button>
      </nav>
      {other ? (
        <form id="other-date" className="pn-other-date" action="/panel">
          <label htmlFor="other-date-day">Día</label>
          <input id="other-date-day" type="date" name="dia" defaultValue={day.date} required />
          <button type="submit" className="pn-button pn-button-light">
            Ver
          </button>
        </form>
      ) : null}

      <dl className="pn-summary">
        <div>
          <dt>reservas</dt>
          <dd>{r.bookings}</dd>
        </div>
        <div>
          <dt>personas</dt>
          <dd>{r.partySize}</dd>
        </div>
        {r.free.length ? (
          <div className="pn-summary-free">
            <dt>
              mesas libres a las {times}
            </dt>
            <dd>{free}</dd>
          </div>
        ) : null}
      </dl>

      <div className="pn-view">
        <a className="pn-skip" href="#lista">
          Ir a la lista
        </a>
        <div className="pn-modes" role="group" aria-label="Ver como">
          <button type="button" aria-pressed={mode === "tablero"} onClick={() => chooseMode("tablero")}>
            Tablero
          </button>
          <button type="button" aria-pressed={mode === "lista"} onClick={() => chooseMode("lista")}>
            Lista
          </button>
        </div>
      </div>

      <div className="pn-board-zone">
        {!r.bookings ? <p className="pn-empty">Sin reservas por ahora.</p> : null}
        <Board day={day} title={title} onOpen={(i, v) => open(i, v)} />
      </div>
      <List day={day} onOpen={(i, v) => open(i, v)} />

      {sheet ? (
        <BookingSheet
          key={sheet.n}
          item={sheet.item}
          initialView={sheet.view}
          backTo={sheet.backTo}
          context={context}
          onClose={() => setSheet(null)}
          open={(item, view) => open(item, sheet.backTo, view)}
        />
      ) : null}
    </div>
  );
}
