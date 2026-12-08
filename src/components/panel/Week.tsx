"use client";
// Week (EXPERIENCE.md, Flujo 5): the coming days with a switch to open and close each one, "Abrir estas
// horas" on partial days, and the forms to close several days or a few hours. If what's being closed
// has confirmed bookings, a sheet lists them with their day-closed WhatsApp and asks "Cerrar igual". The
// bookings aren't cancelled automatically: they go to Avisos.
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
type WeekSheet = { type: "confirm"; closure: Closure; bookings: Booking[]; backTo: string } | { type: "days" | "times"; backTo: string };

const idSwitch = (date: string) => `day-${date}`;

export function Week({ days, context }: { days: WeekDay[]; context: PanelContext }) {
  const { execute, notify } = usePanel();
  const [sheet, setSheet] = useState<WeekSheet | null>(null);
  const [sending, setSending] = useState<string | null>(null);
  const [message, setMessage] = useState<string | null>(null);

  const affected = (c: Closure) =>
    context.bookings.filter((r) => r.status === "confirmada" && closureCovers({ ...c, id: "", status: "activo" }, r.date, r.time)).sort((a, b) => (a.date + a.time).localeCompare(b.date + b.time));

  async function close(c: Closure, confirmed: boolean, backTo: string) {
    const list = affected(c);
    if (list.length && !confirmed) return setSheet({ type: "confirm", closure: c, bookings: list, backTo });
    setSending(backTo);
    setMessage(null);
    const isDay = c.from === c.to && !c.fromTime;
    const r = await execute(isDay ? closeDayAction(c.from, c.reason) : closeAction(c));
    setSending(null);
    if (!r.ok) {
      if (r.error === "invalid_data") setMessage(errorText(r.error, "detail" in r ? r.detail : undefined));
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
      <div className="pn-button-row pn-week-buttons">
        <button type="button" id="close-days" className="pn-button pn-button-light" onClick={() => setSheet({ type: "days", backTo: "close-days" })}>
          Cerrar varios días
        </button>
        <button type="button" id="close-times" className="pn-button pn-button-light" onClick={() => setSheet({ type: "times", backTo: "close-times" })}>
          Cerrar unas horas
        </button>
      </div>
      <ul className="pn-week">
        {days.map((d) => {
          const name = longDate(d.date);
          const isOpen = d.status === "open" || d.status === "partial";
          const busy = sending === idSwitch(d.date);
          return (
            <li key={d.date} className={`pn-day pn-day-${d.status}`}>
              <div className="pn-day-text">
                <span className="pn-day-name" id={`${idSwitch(d.date)}-name`}>
                  {name}
                </span>
                {/* The word abierto / cerrado goes next to the switch; here, the reason and the bookings. */}
                {d.status === "not_open" || d.reason || d.bookings.length ? (
                  <span className="pn-day-status">
                    {[d.status === "not_open" ? "no abre en la planilla" : d.reason, d.bookings.length ? `${d.bookings.length} ${d.bookings.length === 1 ? "reserva" : "reservas"}` : ""]
                      .filter(Boolean)
                      .join(" · ")}
                  </span>
                ) : null}
                {d.closedTimes.map((h) => (
                  <span key={h.id} className="pn-day-times">
                    {h.text}
                    {h.reason ? ` · ${h.reason}` : ""}
                    <button type="button" id={h.id} className="pn-link-button" aria-disabled={sending === h.id || undefined} onClick={() => sending !== h.id && void openTimes(h.id, d.date)}>
                      Abrir estas horas<span className="sr-only"> del {longDateLowercase(d.date)}</span>
                    </button>
                  </span>
                ))}
              </div>
              {d.status !== "not_open" ? (
                <div className="pn-switch-box">
                  <span className="pn-switch-text" aria-hidden="true">
                    {busy ? "…" : isOpen ? "abierto" : "cerrado"}
                  </span>
                  <button
                    type="button"
                    role="switch"
                    id={idSwitch(d.date)}
                    className="pn-switch"
                    aria-checked={isOpen}
                    aria-labelledby={`${idSwitch(d.date)}-name`}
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

      {sheet?.type === "confirm" ? (
        <Sheet title={closureTitle(sheet.closure)} onClose={() => setSheet(null)} backTo={sheet.backTo}>
          <p className="pn-confirm-text">
            {sheet.bookings.length === 1 ? "Hay 1 reserva confirmada." : `Hay ${sheet.bookings.length} reservas confirmadas.`} No se cancelan solas: escribiles desde acá y quedan en Avisos hasta que las canceles.
          </p>
          <ul className="pn-affected">
            {sheet.bookings.map((r) => (
              <li key={r.id}>
                <span>
                  <b>{r.name}</b> · {partySizeText(r.partySize)} · {longDateLowercase(r.date)} {r.time}
                </span>
                <a className="pn-button pn-button-light pn-button-small" href={customerWhatsappLink("cerrado", r, context.grace)} target="_blank" rel="noreferrer">
                  WhatsApp<span className="sr-only"> a {r.name}, en {LOCALE_NAME[r.locale]} (se abre en WhatsApp)</span>
                </a>
              </li>
            ))}
          </ul>
          {message ? (
            <p className="pn-message" role="alert">
              {message}
            </p>
          ) : null}
          <div className="pn-button-row">
            <button type="button" className="pn-button pn-button-main" aria-disabled={sending !== null || undefined} onClick={() => sending === null && void close(sheet.closure, true, sheet.backTo)}>
              {sending !== null ? "Cerrando…" : "Cerrar igual"}
            </button>
            <button type="button" className="pn-button pn-button-light" onClick={() => setSheet(null)}>
              Volver
            </button>
          </div>
        </Sheet>
      ) : null}

      {sheet?.type === "days" || sheet?.type === "times" ? (
        <Sheet title={sheet.type === "days" ? "Cerrar varios días" : "Cerrar unas horas"} onClose={() => setSheet(null)} backTo={sheet.backTo}>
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

/** Close several days (from, to, reason) or a few hours (day, from time, to time, reason). */
function ClosureForm({
  type,
  context,
  message,
  sending,
  onBack,
  onSend,
}: {
  type: "days" | "times";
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
  // "Hasta la hora" is exclusive (AD-19: hora_desde ≤ h < hora_hasta): the following times and closing time are offered.
  const hd = times.includes(fromTime) ? fromTime : (times[0] ?? "");
  const toOptions = [...times.filter((h) => h > hd), "23:59"];
  const hh = toOptions.includes(toTime) ? toTime : toOptions[0];
  const p = `closure-${type}`;
  return (
    <form
      className="pn-form"
      noValidate
      onSubmit={(e) => {
        e.preventDefault();
        if (type === "days" && to < from) return setError("El último día tiene que ser igual o posterior al primero.");
        if (type === "times" && !hd) return setError("Ese día no abre en la planilla.");
        setError(null);
        onSend(type === "days" ? { from, to, reason: reason || undefined } : { from, to: from, fromTime: hd, toTime: hh, reason: reason || undefined });
      }}
    >
      <div className="pn-fields-row">
        <div className="pn-field">
          <label htmlFor={`${p}-from`}>{type === "days" ? "Desde" : "Día"}</label>
          <input id={`${p}-from`} type="date" min={context.today} value={from} onChange={(e) => (setFrom(e.target.value), to < e.target.value && setTo(e.target.value))} />
        </div>
        {type === "days" ? (
          <div className="pn-field">
            <label htmlFor={`${p}-to`}>Hasta</label>
            <input id={`${p}-to`} type="date" min={from} value={to} onChange={(e) => setTo(e.target.value)} aria-invalid={error ? true : undefined} aria-describedby={error ? `${p}-error` : undefined} />
          </div>
        ) : (
          <>
            <div className="pn-field">
              <label htmlFor={`${p}-hd`}>Desde la hora</label>
              <select id={`${p}-hd`} value={hd} onChange={(e) => setTimeFrom(e.target.value)}>
                {times.map((h) => (
                  <option key={h}>{h}</option>
                ))}
              </select>
            </div>
            <div className="pn-field">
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
      <div className="pn-field">
        <label htmlFor={`${p}-reason`}>
          Motivo <span className="pn-optional">(opcional, lo ve solo el equipo)</span>
        </label>
        <input id={`${p}-reason`} value={reason} maxLength={120} onChange={(e) => setReason(e.target.value)} />
      </div>
      {error || message ? (
        <p className="pn-message" role="alert" id={`${p}-error`}>
          {error ?? message}
        </p>
      ) : null}
      <div className="pn-button-row">
        <button type="submit" className="pn-button pn-button-main" aria-disabled={sending || undefined}>
          {sending ? "Cerrando…" : "Cerrar"}
        </button>
        <button type="button" className="pn-button pn-button-light" onClick={onBack}>
          Volver
        </button>
      </div>
    </form>
  );
}
