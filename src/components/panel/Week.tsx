"use client";
// Semana (EXPERIENCE.md, Flujo 5): los próximos días con un interruptor para abrir y cerrar cada uno, "Abrir estas
// horas" en los días parciales, y los formularios de cerrar varios días y cerrar unas horas. Si lo que se cierra
// tiene reservas confirmadas, una hoja las lista con su WhatsApp de día cerrado y pide "Cerrar igual". Las
// reservas no se cancelan solas: pasan a Avisos.
import { useState } from "react";
import { openDayAction, openTimesAction, closeAction, closeDayAction } from "@/app/(panel)/panel/actions";
import { arrivalTimes } from "@/features/bookings/contract";
import { closureCovers } from "@/features/bookings/tables";
import { partySizeText, type WeekDay } from "@/features/bookings/board";
import type { Booking } from "@/features/bookings/types";
import { customerWhatsappLink } from "@/features/bookings/whatsapp";
import { weekday } from "@/lib/dates";
import { Sheet } from "./Sheet";
import { usePanel } from "./PanelClient";
import { LOCALE_NAME, longDate, longDateLowercase, errorText } from "./texts";
import type { PanelContext } from "./types";

type Closure = { from: string; to: string; fromTime?: string; toTime?: string; reason?: string };
type WeekSheet = { type: "confirmar"; closure: Closure; bookings: Booking[]; backTo: string } | { type: "dias" | "horas"; backTo: string };

const idSwitch = (date: string) => `dia-${date}`;

export function Week({ days, context }: { days: WeekDay[]; context: PanelContext }) {
  const { execute, notify } = usePanel();
  const [sheet, setSheet] = useState<WeekSheet | null>(null);
  const [sending, setSending] = useState<string | null>(null);
  const [message, setMessage] = useState<string | null>(null);

  const affected = (c: Closure) =>
    context.bookings.filter((r) => r.status === "confirmada" && closureCovers({ ...c, id: "", status: "activo" }, r.date, r.time)).sort((a, b) => (a.date + a.time).localeCompare(b.date + b.time));

  async function close(c: Closure, confirmed: boolean, backTo: string) {
    const list = affected(c);
    if (list.length && !confirmed) return setSheet({ type: "confirmar", closure: c, bookings: list, backTo });
    setSending(backTo);
    setMessage(null);
    const isDay = c.from === c.to && !c.fromTime;
    const r = await execute(isDay ? closeDayAction(c.from, c.reason) : closeAction(c));
    setSending(null);
    if (!r.ok) {
      if (r.error === "datos_invalidos") setMessage(errorText(r.error, r.detail));
      return false;
    }
    setSheet(null);
    const text = isDay ? `${longDate(c.from)}: cerrado` : c.fromTime ? `${longDate(c.from)}: horas cerradas` : `Cerrado del ${longDateLowercase(c.from)} al ${longDateLowercase(c.to)}`;
    notify({ text: list.length ? `${text}. Las reservas siguen en Avisos.` : text });
    return true;
  }

  async function open(date: string) {
    setSending(idSwitch(date));
    const r = await execute(openDayAction(date));
    setSending(null);
    if (r.ok) notify({ text: `${longDate(date)}: abierto` });
  }

  async function openTimes(id: string, date: string) {
    setSending(id);
    const r = await execute(openTimesAction(id));
    setSending(null);
    if (r.ok) notify({ text: `${longDate(date)}: horas abiertas` });
  }

  return (
    <>
      <div className="pn-fila-botones pn-semana-botones">
        <button type="button" id="cerrar-dias" className="pn-boton pn-boton-claro" onClick={() => setSheet({ type: "dias", backTo: "cerrar-dias" })}>
          Cerrar varios días
        </button>
        <button type="button" id="cerrar-horas" className="pn-boton pn-boton-claro" onClick={() => setSheet({ type: "horas", backTo: "cerrar-horas" })}>
          Cerrar unas horas
        </button>
      </div>
      <ul className="pn-semana">
        {days.map((d) => {
          const name = longDate(d.date);
          const isOpen = d.status === "abierto" || d.status === "parcial";
          const busy = sending === idSwitch(d.date);
          return (
            <li key={d.date} className={`pn-dia pn-dia-${d.status}`}>
              <div className="pn-dia-texto">
                <span className="pn-dia-nombre" id={`${idSwitch(d.date)}-nombre`}>
                  {name}
                </span>
                {/* La palabra abierto / cerrado va junto al interruptor; acá, el motivo y las reservas. */}
                {d.status === "no_abre" || d.reason || d.bookings.length ? (
                  <span className="pn-dia-estado">
                    {[d.status === "no_abre" ? "no abre en la planilla" : d.reason, d.bookings.length ? `${d.bookings.length} ${d.bookings.length === 1 ? "reserva" : "reservas"}` : ""]
                      .filter(Boolean)
                      .join(" · ")}
                  </span>
                ) : null}
                {d.closedTimes.map((h) => (
                  <span key={h.id} className="pn-dia-horas">
                    {h.text}
                    {h.reason ? ` · ${h.reason}` : ""}
                    <button type="button" id={h.id} className="pn-link-boton" aria-disabled={sending === h.id || undefined} onClick={() => sending !== h.id && void openTimes(h.id, d.date)}>
                      Abrir estas horas<span className="sr-only"> del {longDateLowercase(d.date)}</span>
                    </button>
                  </span>
                ))}
              </div>
              {d.status !== "no_abre" ? (
                <div className="pn-interruptor-caja">
                  <span className="pn-interruptor-texto" aria-hidden="true">
                    {busy ? "…" : isOpen ? "abierto" : "cerrado"}
                  </span>
                  <button
                    type="button"
                    role="switch"
                    id={idSwitch(d.date)}
                    className="pn-interruptor"
                    aria-checked={isOpen}
                    aria-labelledby={`${idSwitch(d.date)}-nombre`}
                    aria-disabled={busy || undefined}
                    onClick={() => {
                      if (busy) return;
                      if (isOpen) void close({ from: d.date, to: d.date }, false, idSwitch(d.date));
                      else void open(d.date);
                    }}
                  />
                </div>
              ) : null}
            </li>
          );
        })}
      </ul>

      {sheet?.type === "confirmar" ? (
        <Sheet title={closureTitle(sheet.closure)} onClose={() => setSheet(null)} backTo={sheet.backTo}>
          <p className="pn-confirmar-texto">
            {sheet.bookings.length === 1 ? "Hay 1 reserva confirmada." : `Hay ${sheet.bookings.length} reservas confirmadas.`} No se cancelan solas: escribiles desde acá y quedan en Avisos hasta que las canceles.
          </p>
          <ul className="pn-afectadas">
            {sheet.bookings.map((r) => (
              <li key={r.id}>
                <span>
                  <b>{r.name}</b> · {partySizeText(r.partySize)} · {longDateLowercase(r.date)} {r.time}
                </span>
                <a className="pn-boton pn-boton-claro pn-boton-chico" href={customerWhatsappLink("cerrado", r, context.grace)} target="_blank" rel="noreferrer">
                  WhatsApp<span className="sr-only"> a {r.name}, en {LOCALE_NAME[r.locale]} (se abre en WhatsApp)</span>
                </a>
              </li>
            ))}
          </ul>
          {message ? (
            <p className="pn-mensaje" role="alert">
              {message}
            </p>
          ) : null}
          <div className="pn-fila-botones">
            <button type="button" className="pn-boton pn-boton-principal" aria-disabled={sending !== null || undefined} onClick={() => sending === null && void close(sheet.closure, true, sheet.backTo)}>
              {sending !== null ? "Cerrando…" : "Cerrar igual"}
            </button>
            <button type="button" className="pn-boton pn-boton-claro" onClick={() => setSheet(null)}>
              Volver
            </button>
          </div>
        </Sheet>
      ) : null}

      {sheet?.type === "dias" || sheet?.type === "horas" ? (
        <Sheet title={sheet.type === "dias" ? "Cerrar varios días" : "Cerrar unas horas"} onClose={() => setSheet(null)} backTo={sheet.backTo}>
          <ClosureForm
            type={sheet.type}
            context={context}
            message={message}
            sending={sending !== null}
            onBack={() => setSheet(null)}
            onSend={(c) => void close(c, false, sheet.backTo)}
          />
        </Sheet>
      ) : null}
    </>
  );
}

const closureTitle = (c: Closure) =>
  c.fromTime ? `Cerrar el ${longDateLowercase(c.from)} de ${c.fromTime} a ${c.toTime}` : c.from === c.to ? `Cerrar el ${longDateLowercase(c.from)}` : `Cerrar del ${longDateLowercase(c.from)} al ${longDateLowercase(c.to)}`;

/** Cerrar varios días (desde, hasta, motivo) o unas horas (día, desde la hora, hasta la hora, motivo). */
function ClosureForm({
  type,
  context,
  message,
  sending,
  onBack,
  onSend,
}: {
  type: "dias" | "horas";
  context: PanelContext;
  message: string | null;
  sending: boolean;
  onBack: () => void;
  onSend: (c: Closure) => void;
}) {
  const [from, setFrom] = useState(context.today);
  const [to, setTo] = useState(context.today);
  const times = arrivalTimes(context.schedules, weekday(from));
  const [fromTime, setTimeFrom] = useState("");
  const [toTime, setTimeTo] = useState("");
  const [reason, setReason] = useState("");
  const [error, setError] = useState<string | null>(null);
  // "Hasta la hora" es exclusiva (AD-19: hora_desde ≤ h < hora_hasta): se ofrecen las horas siguientes y el cierre.
  const hd = times.includes(fromTime) ? fromTime : (times[0] ?? "");
  const toOptions = [...times.filter((h) => h > hd), "23:59"];
  const hh = toOptions.includes(toTime) ? toTime : toOptions[0];
  const p = `cierre-${type}`;
  return (
    <form
      className="pn-form"
      noValidate
      onSubmit={(e) => {
        e.preventDefault();
        if (type === "dias" && to < from) return setError("El último día tiene que ser igual o posterior al primero.");
        if (type === "horas" && !hd) return setError("Ese día no abre en la planilla.");
        setError(null);
        onSend(type === "dias" ? { from, to, reason: reason || undefined } : { from, to: from, fromTime: hd, toTime: hh, reason: reason || undefined });
      }}
    >
      <div className="pn-campos-fila">
        <div className="pn-campo">
          <label htmlFor={`${p}-desde`}>{type === "dias" ? "Desde" : "Día"}</label>
          <input id={`${p}-desde`} type="date" min={context.today} value={from} onChange={(e) => (setFrom(e.target.value), to < e.target.value && setTo(e.target.value))} />
        </div>
        {type === "dias" ? (
          <div className="pn-campo">
            <label htmlFor={`${p}-hasta`}>Hasta</label>
            <input id={`${p}-hasta`} type="date" min={from} value={to} onChange={(e) => setTo(e.target.value)} aria-invalid={error ? true : undefined} aria-describedby={error ? `${p}-error` : undefined} />
          </div>
        ) : (
          <>
            <div className="pn-campo">
              <label htmlFor={`${p}-hd`}>Desde la hora</label>
              <select id={`${p}-hd`} value={hd} onChange={(e) => setTimeFrom(e.target.value)}>
                {times.map((h) => (
                  <option key={h}>{h}</option>
                ))}
              </select>
            </div>
            <div className="pn-campo">
              <label htmlFor={`${p}-hh`}>Hasta la hora</label>
              <select id={`${p}-hh`} value={hh} onChange={(e) => setTimeTo(e.target.value)}>
                {toOptions.map((h) => (
                  <option key={h} value={h}>
                    {h === "23:59" ? "el cierre" : h}
                  </option>
                ))}
              </select>
            </div>
          </>
        )}
      </div>
      <div className="pn-campo">
        <label htmlFor={`${p}-motivo`}>
          Motivo <span className="pn-opcional">(opcional, lo ve solo el equipo)</span>
        </label>
        <input id={`${p}-motivo`} value={reason} maxLength={120} onChange={(e) => setReason(e.target.value)} />
      </div>
      {error || message ? (
        <p className="pn-mensaje" role="alert" id={`${p}-error`}>
          {error ?? message}
        </p>
      ) : null}
      <div className="pn-fila-botones">
        <button type="submit" className="pn-boton pn-boton-principal" aria-disabled={sending || undefined}>
          {sending ? "Cerrando…" : "Cerrar"}
        </button>
        <button type="button" className="pn-boton pn-boton-claro" onClick={onBack}>
          Volver
        </button>
      </div>
    </form>
  );
}
