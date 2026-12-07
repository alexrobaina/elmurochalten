"use client";
// Formulario de Nueva y Editar (EXPERIENCE.md): personas sin tope, día, hora de Horarios, datos del cliente,
// idioma (solo en Nueva) y nota. Con personas, día y hora, propone una mesa con la misma lógica que el servidor
// (resolveTable → assignTable canal panel) en una fila con "Cambiar". Los errores van debajo de cada campo y el
// foco va al primero.
import { useMemo, useRef, useState } from "react";
import { ulid } from "ulid";
import { editAction, newBookingAction, type ActionErrorCode, type PanelResponse } from "@/app/(panel)/panel/actions";
import { arrivalTimes } from "@/features/bookings/contract";
import { resolveTable, type PanelErrorDetail } from "@/features/bookings/table-choice";
import { tableIdsOf } from "@/features/bookings/tables";
import type { PanelBookingResult } from "@/features/bookings/panel";
import { shortTime, tablesText } from "@/features/bookings/board";
import type { Booking } from "@/features/bookings/types";
import { customerWhatsappLink } from "@/features/bookings/whatsapp";
import { weekday } from "@/lib/dates";
import { LOCALES, type Locale } from "@/lib/i18n";
import { usePanel } from "./PanelClient";
import { TablePicker } from "./TablePicker";
import { DAY_CLOSED, LOCALE_NAME, LOCALE_OPTION, fieldsSummary, errorText } from "./texts";
import { snapshotOf, type PanelContext } from "./types";

const ERRORS: Record<string, string> = {
  date: "Elegí un día desde hoy.",
  time: "Elegí una hora de la lista.",
  partySize: "Escribí cuántas personas son.",
  name: "Escribí el nombre.",
  phone: "Escribí el teléfono con código de país, por ejemplo +54 9 2962 12 3456.",
  email: "Escribí un mail válido: le mandamos la confirmación.",
  note: "La nota es muy larga.",
  table: "Esa mesa ya no está en la planilla. Elegí otra.",
};
const ORDER = ["partySize", "date", "time", "name", "phone", "email", "note", "table"];

type Props =
  | { mode: "nueva"; context: PanelContext; initialDate: string }
  | { mode: "editar"; context: PanelContext; booking: Booking; onSaved: (r: PanelBookingResult & { mailSent: boolean | null }) => void; onBack: () => void };

export function BookingForm(props: Props) {
  const { context } = props;
  const initial = props.mode === "editar" ? props.booking : null;
  const { execute } = usePanel();
  const [requestId, setRequestId] = useState(() => ulid());
  const [partySize, setPartySize] = useState(String(initial?.partySize ?? 2));
  const [date, setDate] = useState(initial?.date ?? (props.mode === "nueva" ? props.initialDate : context.today));
  const times = useMemo(() => arrivalTimes(context.schedules, weekday(date)), [context.schedules, date]);
  const [chosenTime, setTime] = useState(initial?.time ?? "");
  const time = times.includes(chosenTime) ? chosenTime : (initial && date === initial.date ? initial.time : (times[0] ?? ""));
  const [name, setName] = useState(initial?.name ?? "");
  const [phone, setPhone] = useState(initial?.phone ?? "");
  const [email, setEmail] = useState(initial?.email ?? "");
  const [locale, setLocale] = useState<Locale>(initial?.locale ?? "es");
  const [note, setNote] = useState(initial?.note ?? "");
  const [chosen, setChosen] = useState<string[]>([]);
  const [selector, setSelector] = useState(false);
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [message, setMessage] = useState<{ text: string; forceable: boolean } | null>(null);
  const [sending, setSending] = useState(false);
  const [saved, setSaved] = useState<{ booking: Booking; mail: boolean | null } | null>(null);
  const formRef = useRef<HTMLFormElement>(null);
  /** Datos del último intento que falló (para saber si un reintento es el mismo pedido). */
  const failed = useRef<string | null>(null);
  const messageRef = useRef<HTMLParagraphElement>(null);
  const idf = props.mode === "editar" ? `ed-${initial?.id}` : "nueva";

  // Vacío o 0 no es "1": se marca el campo al guardar. Para proponer mesa mientras se escribe, al menos 1.
  const validPartySize = Number.parseInt(partySize, 10) || 0;
  const p = Math.max(1, validPartySize);
  const snap = snapshotOf(context, initial?.id);
  const current = initial ? tableIdsOf(initial) : [];
  const proposal = time ? resolveTable(p, date, time, {}, snap, current) : null;
  const changesDay = initial && date !== initial.date && (initial.arrivedAt || initial.releasedAt);
  const showSelector = selector || chosen.length > 0 || (proposal !== null && !proposal.ok && proposal.error !== "dia_cerrado");

  const errorFor = (c: string) =>
    errors[c] ? (
      <p className="pn-error-campo" id={`${idf}-${c}-error`}>
        {errors[c]}
      </p>
    ) : null;
  const aria = (c: string, help?: string) => ({
    "aria-invalid": errors[c] ? (true as const) : undefined,
    "aria-describedby": [help, errors[c] ? `${idf}-${c}-error` : ""].filter(Boolean).join(" ") || undefined,
  });

  function showFields(fields: string[]) {
    const e = Object.fromEntries(fields.map((c) => [c, ERRORS[c] ?? "Revisá este dato."]));
    setErrors(e);
    setMessage(fields.length > 1 ? { text: fieldsSummary(fields), forceable: false } : null);
    const first = ORDER.find((c) => e[c]);
    requestAnimationFrame(() => formRef.current?.querySelector<HTMLElement>(`[name="${first}"]`)?.focus());
  }

  function showError(error: ActionErrorCode, detail?: PanelErrorDetail) {
    if (error === "datos_invalidos" && detail?.fields?.length) return showFields(detail.fields);
    const forceable = error === "sin_cupo" || error === "grupo_grande" || error === "mesa_ocupada";
    if (forceable) setSelector(true);
    setMessage({ text: errorText(error, detail, props.mode === "nueva" ? "nueva" : "editar"), forceable });
    requestAnimationFrame(() => messageRef.current?.focus());
  }

  async function send(force: boolean) {
    if (sending) return;
    const missing = [validPartySize < 1 && "partySize", !name.trim() && "name", !phone.trim() && "phone", !email.trim() && "email", !time && "time"].filter(Boolean) as string[];
    if (missing.length) return showFields(missing);
    setErrors({});
    setMessage(null);
    setSending(true);
    const data = { date, time, partySize: p, name, phone, email, note, tableIds: chosen.length ? chosen : undefined, force: force || undefined };
    let r: PanelResponse<PanelBookingResult & { mailSent: boolean | null }>;
    // La misma clave solo para reintentar el mismo pedido (respuesta perdida): si después de un intento fallido
    // cambió algún dato, es otro pedido y lleva otra clave (si no, el servidor lo toma por un duplicado distinto).
    const signature = JSON.stringify({ ...data, locale });
    let usedRequestId = requestId;
    if (props.mode === "nueva" && failed.current !== null && failed.current !== signature) {
      usedRequestId = ulid();
      setRequestId(usedRequestId);
    }
    if (props.mode === "nueva") r = await execute(newBookingAction({ ...data, requestId: usedRequestId, locale }));
    else {
      // Solo lo que cambió: un dato viejo que no se tocó (un teléfono cargado a mano) no frena la edición.
      const before = props.booking;
      const changes = Object.fromEntries(
        Object.entries(data).filter(([k, v]) => k === "tableIds" || k === "force" || String(v ?? "") !== String((before as Record<string, unknown>)[k] ?? "")),
      );
      r = await execute(editAction(before.id, changes));
    }
    setSending(false);
    failed.current = r.ok ? null : signature;
    if (!r.ok) return showError(r.error, r.detail);
    if (props.mode === "editar") return props.onSaved(r.data);
    setSaved({ booking: r.data.booking, mail: r.data.mailSent });
    setRequestId(ulid());
  }

  if (saved) {
    const r = saved.booking;
    return (
      <div className="pn-guardada" role="status">
        <p className="pn-guardada-titulo" tabIndex={-1} ref={(el) => el?.focus()}>
          Reserva guardada · {tablesText(r).replace(/^m/, "M")}, {r.time} · {saved.mail === null ? "ya estaba cargada" : saved.mail === false ? "no pudimos mandar el mail (queda en Avisos)" : "le mandamos el mail"}
        </p>
        <p className="pn-guardada-detalle">
          {r.name}, {r.partySize} {r.partySize === 1 ? "persona" : "personas"}
          {r.forced ? " · forzada" : ""}
        </p>
        <div className="pn-fila-botones">
          <a className="pn-boton" href={customerWhatsappLink("confirmacion", r, context.grace)} target="_blank" rel="noreferrer">
            Escribir por WhatsApp<span className="pn-boton-nota"> en {LOCALE_NAME[r.locale]}</span>
            <span className="sr-only"> (se abre en WhatsApp)</span>
          </a>
          <button
            type="button"
            className="pn-boton pn-boton-claro"
            onClick={() => {
              setSaved(null);
              setName("");
              setPhone("");
              setEmail("");
              setNote("");
              setChosen([]);
              setSelector(false);
            }}
          >
            Cargar otra
          </button>
        </div>
      </div>
    );
  }

  return (
    <form
      ref={formRef}
      className="pn-form"
      noValidate
      onSubmit={(e) => {
        e.preventDefault();
        void send(false);
      }}
    >
      <div className="pn-campos-fila">
        <div className="pn-campo pn-campo-personas">
          <label htmlFor={`${idf}-partySize`}>Personas</label>
          <div className="pn-stepper">
            <button type="button" aria-label="Una persona menos" onClick={() => setPartySize(String(Math.max(1, p - 1)))}>
              −
            </button>
            <input id={`${idf}-partySize`} name="partySize" inputMode="numeric" value={partySize} onChange={(e) => setPartySize(e.target.value.replace(/\D/g, "").slice(0, 3))} {...aria("partySize")} />
            <button type="button" aria-label="Una persona más" onClick={() => setPartySize(String(p + 1))}>
              +
            </button>
          </div>
          {errorFor("partySize")}
        </div>
        <div className="pn-campo">
          <label htmlFor={`${idf}-date`}>Día</label>
          <input id={`${idf}-date`} name="date" type="date" min={context.today} value={date} onChange={(e) => setDate(e.target.value)} {...aria("date", changesDay ? `${idf}-aviso-dia` : undefined)} />
          {errorFor("date")}
        </div>
        <div className="pn-campo">
          <label htmlFor={`${idf}-time`}>Hora</label>
          <select id={`${idf}-time`} name="time" value={time} onChange={(e) => setTime(e.target.value)} {...aria("time")}>
            {times.length ? times.map((h) => <option key={h}>{h}</option>) : <option value="">Ese día no abre</option>}
          </select>
          {errorFor("time")}
        </div>
      </div>
      {changesDay ? (
        <p className="pn-aviso" id={`${idf}-aviso-dia`} role="status">
          Cambiar el día borra Llegaron y Mesa liberada.
        </p>
      ) : null}

      <div className="pn-mesa-propuesta">
        <span id={`${idf}-mesa-leyenda`}>Mesa</span>
        {chosen.length ? (
          <b>{tablesText({ tableId: chosen.join(",") }).replace(/^m/, "M")} · elegida</b>
        ) : proposal?.ok ? (
          <b>
            {tablesText({ tableId: proposal.data.tableId }).replace(/^m/, "M")}
            {initial && proposal.data.tableId !== initial.tableId ? " · cambia" : ""}
            {proposal.data.shared ? " · compartida" : ""}
          </b>
        ) : proposal && proposal.error === "dia_cerrado" ? (
          <b className="pn-texto-alerta">día cerrado</b>
        ) : (
          <b className="pn-texto-alerta">sin mesa libre</b>
        )}
        <button type="button" className="pn-link-boton" aria-expanded={showSelector} onClick={() => (showSelector ? (setSelector(false), setChosen([])) : setSelector(true))}>
          {showSelector ? "Usar la propuesta" : "Cambiar"}
        </button>
      </div>
      {proposal && !proposal.ok && !message ? (
        <p className="pn-aviso" role="status">
          {proposal.error === "dia_cerrado" ? DAY_CLOSED : errorText(proposal.error, proposal.detail, props.mode === "nueva" ? "nueva" : "editar")}
        </p>
      ) : null}
      {showSelector && time ? <TablePicker date={date} time={time} partySize={p} snap={snap} chosen={chosen} onChange={setChosen} legendId={`${idf}-mesa-leyenda`} /> : null}

      <div className="pn-campo">
        <label htmlFor={`${idf}-name`}>Nombre</label>
        <input id={`${idf}-name`} name="name" autoComplete="off" value={name} onChange={(e) => setName(e.target.value)} {...aria("name")} />
        {errorFor("name")}
      </div>
      <div className="pn-campo">
        <label htmlFor={`${idf}-phone`}>Teléfono</label>
        <input id={`${idf}-phone`} name="phone" type="tel" inputMode="tel" autoComplete="off" value={phone} onChange={(e) => setPhone(e.target.value)} {...aria("phone", `${idf}-tel-ayuda`)} />
        <p className="pn-ayuda" id={`${idf}-tel-ayuda`}>
          Con código de país si no es de Argentina, por ejemplo +44 7911 123456.
        </p>
        {errorFor("phone")}
      </div>
      <div className="pn-campo">
        <label htmlFor={`${idf}-email`}>Mail</label>
        <input id={`${idf}-email`} name="email" type="email" inputMode="email" autoComplete="off" value={email} onChange={(e) => setEmail(e.target.value)} {...aria("email")} />
        {errorFor("email")}
      </div>
      {props.mode === "nueva" ? (
        <fieldset className="pn-campo pn-idiomas">
          <legend>Idioma de la reserva</legend>
          <div>
            {LOCALES.map((i) => (
              <label key={i} className="pn-opcion">
                <input type="radio" name="locale" value={i} checked={locale === i} onChange={() => setLocale(i)} />
                <span>{LOCALE_OPTION[i]}</span>
              </label>
            ))}
          </div>
        </fieldset>
      ) : null}
      <div className="pn-campo">
        <label htmlFor={`${idf}-note`}>
          Nota <span className="pn-opcional">(opcional)</span>
        </label>
        <textarea id={`${idf}-note`} name="note" rows={2} value={note} onChange={(e) => setNote(e.target.value)} lang={locale} {...aria("note")} />
        {errorFor("note")}
      </div>

      {message ? (
        <p className="pn-mensaje" role="alert" tabIndex={-1} ref={messageRef}>
          {message.text}
        </p>
      ) : null}
      <div className="pn-fila-botones">
        <button type="submit" className="pn-boton pn-boton-principal" aria-disabled={sending || undefined}>
          {sending ? "Guardando…" : props.mode === "nueva" ? "Guardar reserva" : "Guardar cambios"}
        </button>
        {chosen.length > 0 || (message?.forceable && props.mode === "editar") ? (
          <button type="button" className="pn-boton pn-boton-claro" aria-disabled={sending || undefined} onClick={() => void send(true)}>
            Forzar{chosen.length ? ` ${tablesText({ tableId: chosen.join(",") })}` : ""}
          </button>
        ) : null}
        {props.mode === "editar" ? (
          <button type="button" className="pn-boton pn-boton-claro" onClick={props.onBack}>
            Volver
          </button>
        ) : null}
      </div>
      {proposal?.ok && !chosen.length && time ? <p className="pn-ayuda">Propuesta para {p} a las {shortTime(time)}: la confirma el servidor al guardar.</p> : null}
    </form>
  );
}
