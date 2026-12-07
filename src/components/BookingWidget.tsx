"use client";
// Widget de reservas (AD-15, EXPERIENCE.md · Widget). Personas → día → horario, con el estado de cada día y de
// cada horario para esas personas. La ventana llega calculada del servidor (queryAvailability de 1 a
// max_personas_reserva): cambiar las personas no hace otro viaje. El navegador solo vuelve a aplicar lo que
// depende del reloj (adjustAvailability). Sin JS: un formulario simple que va a la misma server action.
import { useActionState, useEffect, useRef, useState, useSyncExternalStore, type FormEvent, type ReactNode } from "react";
import { ulid } from "ulid";
import type { TextKey } from "@/content/dictionaries";
import {
  adjustAvailability,
  type BookingConfig,
  type AvailabilityDay,
  type BookingFormState,
  type AvailabilitySlot,
  type BookingTicket,
  type PartyAvailability,
  type AvailabilityByPartySize,
} from "@/features/bookings/contract";
import { emphasis } from "@/lib/emphasis";
import { chaltenDate, formatDate, instant, addDays } from "@/lib/dates";
import type { Locale } from "@/lib/i18n";

type WidgetKey = Extract<TextKey, `w.${string}` | `e.${string}` | `t.${string}` | `wa.${string}`>;
export type WidgetTexts = Record<WidgetKey, string>;

type Props = {
  locale: Locale;
  intlLocale: string;
  availability: AvailabilityByPartySize;
  config: BookingConfig;
  /** Número de WhatsApp de Config (solo dígitos); vacío: wa.me deja elegir el chat. */
  whatsapp: string;
  map: string;
  address: string;
  texts: WidgetTexts;
  action: (previous: BookingFormState, form: FormData) => Promise<BookingFormState>;
};

// "Ahora" solo existe en el navegador: en el servidor el widget sale en su versión sin JS.
// Se renueva cuando la pestaña vuelve a estar visible, para no ofrecer horarios que ya pasaron.
let clientNow: number | null = null;
const subscribe = (notify: () => void) => {
  const handleBack = () => {
    if (document.visibilityState !== "visible") return;
    clientNow = Date.now();
    notify();
  };
  document.addEventListener("visibilitychange", handleBack);
  return () => document.removeEventListener("visibilitychange", handleBack);
};
const getClientNow = () => (clientNow ??= Date.now());
const getServerNow = () => null;

const fill = (s: string, vars: Record<string, string | number>) => s.replace(/\{(\w+)\}/g, (m, k: string) => (k in vars ? String(vars[k]) : m));
const linkWa = (number: string, message: string) => `https://wa.me/${number.replace(/\D/g, "")}?text=${encodeURIComponent(message)}`;
const bookable = (status: string) => status === "libre" || status === "compartida";

export function BookingWidget(props: Props) {
  const [attempt, setAttempt] = useState(0);
  return <Form key={attempt} {...props} back={attempt > 0} anotherBooking={() => setAttempt((n) => n + 1)} />;
}

function Form({ locale, intlLocale, availability, config, whatsapp, map, address, texts: t, action, back, anotherBooking }: Props & { back: boolean; anotherBooking: () => void }) {
  const [status, send, sending] = useActionState(action, { status: "inicial" });
  const nowMs = useSyncExternalStore(subscribe, getClientNow, getServerNow);
  const hasJs = nowMs !== null;
  const values = status.status === "error" ? status.values : undefined;
  const max = config.max_personas_reserva;

  const [partySize, setPartySize] = useState(() => Math.min(Math.max(Number(values?.partySize) || 2, 1), max));
  const [date, setDate] = useState<string | null>(values?.date || null);
  const [dayTouched, setDayTouched] = useState(Boolean(values?.date));
  const [time, setTime] = useState<string | null>(values?.time || null);
  const [notice, setNotice] = useState("");
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [summary, setSummary] = useState("");
  const [returnTo, setReturnTo] = useState(0);

  const titleRef = useRef<HTMLHeadingElement>(null);
  const refError = useRef<HTMLDivElement>(null);
  const checkboxRef = useRef<HTMLInputElement>(null);
  const refStepper = useRef<HTMLDivElement>(null);
  const refForm = useRef<HTMLFormElement>(null);

  const fmt = (f: string, o: Intl.DateTimeFormatOptions) => formatDate(f, intlLocale, o).replace(".", "");
  const long = (f: string) => fmt(f, { weekday: "long", day: "numeric", month: "long" }).replace(",", "");
  const partySizeText = (n: number) => `${n} ${n === 1 ? t["w.p1"] : t["w.pn"]}`;

  // La ventana del servidor; si la acción volvió con una leída bajo el candado, manda esa.
  const source = (status.status === "error" && status.availability) || availability;
  const now = hasJs ? new Date(nowMs) : null;
  const vOf = (p: number): PartyAvailability => {
    const v = source[p] ?? { largeGroup: true, days: [] };
    return now ? adjustAvailability(v, now, config) : v;
  };
  const v = vOf(partySize);
  const firstFree = v.days.find((d) => bookable(d.status));
  const day: AvailabilityDay | undefined = dayTouched ? v.days.find((d) => d.date === date && bookable(d.status)) : firstFree;
  const slot: AvailabilitySlot | undefined = day?.times.find((h) => h.time === time && bookable(h.status));
  const onlyShared = status.status === "error" && status.error === "solo_compartida";
  const showShared = Boolean(slot?.shared);
  const photo = day?.photo ?? (status.status === "error" ? status.photo : undefined);

  // Foco después de cada respuesta del servidor (EXPERIENCE.md · State Patterns).
  useEffect(() => {
    if (status.status === "confirmada") titleRef.current?.focus();
    if (status.status !== "error") return;
    if (status.error === "solo_compartida") {
      checkboxRef.current?.focus();
      checkboxRef.current?.scrollIntoView({ block: "center" });
      return;
    }
    if (status.error === "datos_invalidos" && status.fields?.length) {
      const first = refForm.current?.querySelector<HTMLElement>('[aria-invalid="true"]');
      if (first) return first.focus();
    }
    refError.current?.focus();
  }, [status]);

  // "Hacer otra reserva" lleva el foco al stepper.
  useEffect(() => {
    if (back) refStepper.current?.querySelector("button")?.focus();
  }, [back]);

  /** La región se vacía y se vuelve a escribir, para que el lector la anuncie aunque repita el texto. */
  function announce(message: string) {
    setNotice("");
    setTimeout(() => setNotice(message), 40);
  }

  function changePartySize(p: number) {
    if (p < 1 || p > max || p === partySize) return;
    setNotice("");
    const nextAvailability = vOf(p);
    if (dayTouched && date) {
      const stillValid = nextAvailability.days.find((d) => d.date === date && bookable(d.status));
      if (!stillValid) {
        setDate(null);
        setTime(null);
        announce(fill(t["w.deseleccion"], { dia: long(date), personas: partySizeText(p) }));
      }
    }
    setPartySize(p);
  }

  function pickDay(d: AvailabilityDay) {
    if (!bookable(d.status)) {
      const key = d.status === "completo" ? "w.avisoDiaCompleto" : "w.avisoDiaCerrado";
      return announce(fill(t[key], { dia: long(d.date), personas: partySizeText(partySize) }));
    }
    setDayTouched(true);
    setDate(d.date);
    setNotice("");
  }

  function pickTime(h: AvailabilitySlot) {
    if (!bookable(h.status)) {
      const key = h.status === "bloqueada" ? "w.avisoHoraCerrada" : h.status === "pasada" ? "w.avisoDirecto" : "w.avisoCompleto";
      return announce(fill(t[key], { hora: h.time, personas: partySizeText(partySize) }));
    }
    if (!dayTouched && day) {
      setDayTouched(true);
      setDate(day.date);
    }
    setTime(h.time);
    setNotice("");
    setErrors((e) => ({ ...e, time: "", acceptShared: "" }));
  }

  // Errores del servidor por campo (datos_invalidos), con los textos del widget.
  const serverErrors: Record<string, string> = {};
  if (status.status === "error" && status.error === "datos_invalidos") {
    for (const c of status.fields ?? []) {
      if (c === "name") serverErrors.name = t["w.errName"];
      else if (c === "email") serverErrors.email = t["w.errEmail"];
      else if (c === "phone") serverErrors.phone = locale !== "es" && !values?.phone?.trim().startsWith("+") ? t["w.errTelPlus"] : t["w.errPhone"];
      else if (c === "date" || c === "time" || c === "partySize") serverErrors.time = t["w.errSlot"];
    }
  }
  const error = (field: string) => errors[field] ?? serverErrors[field] ?? "";

  const labels: Record<string, string> = {
    time: t["w.horario"].toLocaleLowerCase(intlLocale),
    acceptShared: t["w.compartida"],
    name: t["w.nombre"].toLocaleLowerCase(intlLocale),
    phone: t["w.tel"],
    email: t["w.email"].toLocaleLowerCase(intlLocale),
  };
  const buildSummary = (fields: string[]) =>
    fields.length > 1
      ? fill(t["w.errResumen"], { n: fields.length, campos: new Intl.ListFormat(intlLocale, { type: "conjunction" }).format(fields.map((c) => labels[c])) })
      : "";

  function handleSubmit(e: FormEvent<HTMLFormElement>) {
    if (!hasJs) return;
    const f = e.currentTarget;
    const field = (n: string) => f.elements.namedItem(n) as HTMLInputElement | null;
    const nextErrors: Record<string, string> = {};
    if (!day || !slot) nextErrors.time = t["w.errSlot"];
    else if (slot.shared && !checkboxRef.current?.checked) nextErrors.acceptShared = fill(t["w.errCompartida"], { hora: slot.time });
    if (!field("name")?.value.trim()) nextErrors.name = t["w.errName"];
    const tel = field("phone")?.value.trim() ?? "";
    if (!tel || tel.replace(/\D/g, "").length < 6) nextErrors.phone = t["w.errPhone"];
    else if (locale !== "es" && !tel.startsWith("+")) nextErrors.phone = t["w.errTelPlus"];
    if (!field("email")?.value.trim() || !field("email")?.checkValidity()) nextErrors.email = t["w.errEmail"];
    const fields = Object.keys(nextErrors);
    setErrors(nextErrors);
    if (fields.length) {
      e.preventDefault();
      setSummary(buildSummary(fields));
      setReturnTo((n) => n + 1);
      // El foco va al primer campo con error (el horario no es un campo: se anuncia en el resumen).
      requestAnimationFrame(() => {
        const first = f.querySelector<HTMLElement>('[aria-invalid="true"]');
        if (first) first.focus();
        else refError.current?.focus();
      });
      return;
    }
    setSummary("");
    const requestId = field("requestId");
    if (requestId && !requestId.value) requestId.value = ulid();
  }

  // ── Confirmada: el ticket reemplaza al formulario.
  if (status.status === "confirmada") {
    return <Ticket booking={status.booking} t={t} intlLocale={intlLocale} whatsapp={whatsapp} map={map} address={address} titleRef={titleRef} anotherBooking={hasJs ? anotherBooking : undefined} />;
  }

  // ── Sin servicio: "Ya casi: mandanos la reserva por WhatsApp".
  if (status.status === "error" && status.error === "servicio_no_disponible" && status.booking) {
    const r = status.booking;
    return (
      <div className="ticket ticket-wa">
        <Check />
        <h3 tabIndex={-1} ref={titleRef}>
          {t["t.title"]}
        </h3>
        <dl className="tbody">
          <dt>{t["t.dia"]}</dt>
          <dd>{long(r.date)}</dd>
          <dt>{t["t.hora"]}</dt>
          <dd>{r.time}</dd>
          <dt>{t["t.mesa"]}</dt>
          <dd>{partySizeText(r.partySize)}</dd>
          <dt>{t["t.nombre"]}</dt>
          <dd>{r.name}</dd>
        </dl>
        <p>{t["t.text"]}</p>
        <a className="btn btn-wa" href={status.whatsapp} target="_blank" rel="noopener">
          {t["t.wa"]}
          <span className="sr-only"> {t["w.abreWa"]}</span>
        </a>
        <button type="button" className="btn again" onClick={anotherBooking}>
          {t["t.again"]}
        </button>
      </div>
    );
  }

  // Mensaje general (servidor o resumen de validación) y salida por WhatsApp.
  let message = summary;
  let waError: string | undefined;
  if (!message && status.status === "error") {
    const e = status.error;
    const n = Number(values?.partySize) || partySize;
    waError = status.whatsapp;
    if (e === "datos_invalidos") message = status.fields?.length ? buildSummary(status.fields.filter((c) => c in labels)) : t["e.datos_invalidos"];
    else if (e === "sin_cupo") message = fill(t["e.sin_cupo"], { n: partySizeText(n) });
    else if (e === "grupo_grande" && n <= max) message = fill(t["w.sinMesa"], { personas: partySizeText(n) });
    else if (e !== "solo_compartida") message = t[`e.${e}`];
  }
  const checkboxError = error("acceptShared") || (onlyShared && time === values?.time ? fill(t["e.solo_compartida"], { hora: values?.time ?? "" }) : "");

  const waSimple = linkWa(whatsapp, t["wa.simple"]);
  const waGroup = linkWa(whatsapp, fill(t["wa.grupo"], { max }));
  const wa = (href: string, text: string) => (
    <a className="w-wa" href={href} target="_blank" rel="noopener">
      {text}
      <span className="sr-only"> {t["w.abreWa"]}</span>
    </a>
  );

  const checkbox = (
    <div className="w-comp">
      {/* eslint-disable-next-line @next/next/no-img-element -- la foto ya está optimizada (scripts/optimize-images.mjs) */}
      {photo ? <img className="w-comp-foto" src={photo} alt={t["w.compartidaAlt"]} width={800} height={600} loading="lazy" decoding="async" /> : null}
      <p id="r-comp-txt">{emphasizeFirstPart(t["w.compartidaTexto"])}</p>
      <label className="w-check" htmlFor="r-compartida">
        <input
          ref={checkboxRef}
          key={`${day?.date}-${time}`}
          type="checkbox"
          id="r-compartida"
          name="acceptShared"
          value="1"
          required
          defaultChecked={false}
          aria-invalid={checkboxError ? true : undefined}
          aria-describedby={checkboxError ? "r-comp-txt r-comp-err" : "r-comp-txt"}
          autoFocus={!hasJs && onlyShared ? true : undefined}
          onChange={() => setErrors((e) => ({ ...e, acceptShared: "" }))}
        />
        <span>{t["w.compartidaAcepto"]}</span>
      </label>
      {checkboxError && (
        <p className="w-field-err" id="r-comp-err">
          {checkboxError}
        </p>
      )}
    </div>
  );

  // ── Pasos con JS.
  const allClosed = v.days.every((d) => d.status === "cerrado" || d.status === "no_abre");
  const allFull = !allClosed && !firstFree;
  const noOptions = v.largeGroup || allClosed || allFull;

  let steps: ReactNode;
  if (hasJs) {
    steps = (
      <>
        <input type="hidden" name="date" value={day?.date ?? ""} />
        <input type="hidden" name="partySize" value={partySize} />
        <input type="hidden" name="time" value={slot?.time ?? ""} />
        <div className="w-step">
          <div className="w-label">
            <span id="l-personas">{t["w.personas"]}</span>
          </div>
          <div className="stepper" role="group" aria-labelledby="l-personas" ref={refStepper}>
            <button type="button" aria-label={t["w.menos"]} aria-disabled={partySize <= 1 || undefined} onClick={() => changePartySize(partySize - 1)}>
              −
            </button>
            <output aria-live="polite">
              {partySize}
              <span className="sr-only"> {partySize === 1 ? t["w.p1"] : t["w.pn"]}</span>
            </output>
            <button type="button" aria-label={t["w.mas"]} aria-disabled={partySize >= max || undefined} onClick={() => changePartySize(partySize + 1)}>
              +
            </button>
          </div>
          {partySize >= max && wa(waGroup, fill(t["w.grupo"], { max }))}
        </div>

        <div className="w-step">
          <div className="w-label">
            <span id="l-dia">{t["w.dia"]}</span>
            <output>{day ? long(day.date) : ""}</output>
          </div>
          {v.largeGroup ? (
            <div className="w-vacio">
              <p>{fill(t["w.sinMesa"], { personas: partySizeText(partySize) })}</p>
              {wa(waSimple, t["t.whatsapp"])}
            </div>
          ) : allClosed ? (
            <div className="w-vacio">
              <p>{t["w.todoCerrado"]}</p>
              {wa(waSimple, t["t.whatsapp"])}
            </div>
          ) : (
            <>
              <div className="dates" role="group" aria-labelledby="l-dia">
                {v.days.map((d) => (
                  <button
                    key={d.date}
                    type="button"
                    className={d.status === "compartida" ? "date comp" : "date"}
                    aria-pressed={day?.date === d.date}
                    aria-disabled={!bookable(d.status) || undefined}
                    onClick={() => pickDay(d)}
                  >
                    <small>{fmt(d.date, { weekday: "short" })}</small>
                    <b>{Number(d.date.slice(8))}</b>
                    <span>{dayWord(d.status, t)}</span>
                  </button>
                ))}
              </div>
              {allFull && (
                <div className="w-vacio">
                  <p>{fill(t["w.todoCompleto"], { n: partySizeText(partySize) })}</p>
                  {wa(waSimple, t["t.whatsapp"])}
                </div>
              )}
            </>
          )}
        </div>

        {!noOptions && (
          <div className="w-step">
            <div className="w-label">
              <span id="l-hora">{t["w.horario"]}</span>
              <output>{slot?.time ?? t["w.pick"]}</output>
            </div>
            <div className="slots" role="group" aria-labelledby="l-hora" aria-describedby={error("time") ? "r-hora-err" : undefined}>
              {(day?.times ?? []).map((h) => (
                <button
                  key={h.time}
                  type="button"
                  className={h.status === "compartida" ? "slot comp" : "slot"}
                  aria-pressed={slot?.time === h.time}
                  aria-disabled={!bookable(h.status) || undefined}
                  onClick={() => pickTime(h)}
                >
                  {h.time}
                  <small>
                    <span className="sr-only">, </span>
                    {timeWord(h.status, t)}
                  </small>
                </button>
              ))}
            </div>
            {error("time") && (
              <p className="w-field-err" id="r-hora-err">
                {error("time")}
              </p>
            )}
            {showShared && checkbox}
          </div>
        )}
        <p className="w-aviso" role="status">
          {notice}
        </p>
      </>
    );
  } else {
    // ── Sin JS: personas, fecha y hora en select. La server action valida todo.
    const all = Object.values(source).flatMap((x) => x.days);
    const dates = [...new Set(all.filter((d) => d.status !== "cerrado" && d.status !== "no_abre").map((d) => d.date))].sort();
    const times = [...new Set(all.flatMap((d) => d.times.map((h) => h.time)))].sort();
    steps = (
      <div className="w-step">
        <div className="w-nojs">
          <div className="field">
            <label htmlFor="r-personas">{t["w.personas"]}</label>
            <select id="r-personas" name="partySize" defaultValue={values?.partySize || "2"}>
              {Array.from({ length: max }, (_, i) => i + 1).map((p) => (
                <option key={p} value={p}>
                  {partySizeText(p)}
                </option>
              ))}
            </select>
          </div>
          <div className="field">
            <label htmlFor="r-fecha">{t["w.dia"]}</label>
            <select id="r-fecha" name="date" required defaultValue={values?.date} aria-invalid={error("time") ? true : undefined}>
              {dates.map((f) => (
                <option key={f} value={f}>
                  {long(f)}
                </option>
              ))}
            </select>
          </div>
          <div className="field">
            <label htmlFor="r-hora">{t["w.horario"]}</label>
            <select id="r-hora" name="time" required defaultValue={values?.time} aria-invalid={error("time") ? true : undefined}>
              {times.map((h) => (
                <option key={h}>{h}</option>
              ))}
            </select>
          </div>
        </div>
        {/* La casilla es obligatoria: sin JS solo aparece cuando el servidor dijo que solo queda compartida. */}
        {onlyShared && checkbox}
        {wa(waGroup, fill(t["w.grupo"], { max }))}
      </div>
    );
  }

  const field = (id: string, name: string, label: string, input: (props: Record<string, unknown>) => ReactNode, help?: string) => {
    const err = error(name);
    const describe = [help ? `${id}-ayuda` : "", err ? `${id}-err` : ""].filter(Boolean).join(" ") || undefined;
    const firstError = !hasJs && !onlyShared && Object.keys(serverErrors)[0] === name;
    return (
      <div className={name === "email" ? "field full" : "field"}>
        <label htmlFor={id}>{label}</label>
        {input({ id, name: name, "aria-invalid": err ? true : undefined, "aria-describedby": describe, autoFocus: firstError || undefined })}
        {help && (
          <small className="w-ayuda" id={`${id}-ayuda`}>
            {help}
          </small>
        )}
        {err && (
          <small className="w-field-err" id={`${id}-err`}>
            {err}
          </small>
        )}
      </div>
    );
  };

  return (
    <form ref={refForm} action={send} onSubmit={handleSubmit} noValidate={hasJs}>
      {!hasJs && status.status === "error" && <title>{`${t["w.tituloError"]} · El Muro`}</title>}
      {!hasJs && message && (
        <p className="w-error w-error-top" role="alert">
          {message}
        </p>
      )}
      <input type="hidden" name="locale" value={locale} />
      <input type="hidden" name="requestId" defaultValue="" />
      <div className="hp" aria-hidden="true">
        <label>
          {t["w.honeypot"]}
          <input name="website" tabIndex={-1} autoComplete="off" />
        </label>
      </div>

      {steps}

      {!(hasJs && noOptions) && (
        <>
          <div className="fields">
            {field("r-nombre", "name", t["w.nombre"], (p) => <input {...p} autoComplete="name" required maxLength={80} defaultValue={values?.name} />)}
            {field(
              "r-tel",
              "phone",
              t["w.tel"],
              (p) => <input {...p} type="tel" inputMode="tel" autoComplete="tel" required maxLength={30} placeholder={t["w.telPh"]} defaultValue={values?.phone} />,
              t["w.telAyuda"],
            )}
            {field("r-email", "email", t["w.email"], (p) => <input {...p} type="email" autoComplete="email" required maxLength={120} defaultValue={values?.email} />)}
            <div className="field full">
              <label htmlFor="r-nota">{t["w.nota"]}</label>
              <textarea id="r-nota" name="note" rows={2} maxLength={500} defaultValue={values?.note} />
            </div>
          </div>
          <div className="w-error" ref={refError} tabIndex={-1} role={hasJs ? "alert" : undefined}>
            {hasJs && message && <p key={returnTo}>{message}</p>}
            {waError && wa(waError, t["t.whatsapp"])}
          </div>
          <button type="submit" className="btn w-submit" data-cursor="OK" disabled={sending}>
            <span>{sending ? t["w.enviando"] : t["w.confirmar"]}</span>
          </button>
          <p className="w-priv">{t["w.privacidad"]}</p>
        </>
      )}
    </form>
  );
}

/** "Mesa compartida: una mesa larga…" → la primera parte en negrita, como en el mockup. */
function emphasizeFirstPart(text: string): ReactNode {
  const i = text.indexOf(":");
  if (i < 0) return text;
  return (
    <>
      <strong>{text.slice(0, i + 1)}</strong>
      {text.slice(i + 1)}
    </>
  );
}

function dayWord(status: AvailabilityDay["status"], t: WidgetTexts) {
  if (status === "libre") return t["w.free"];
  if (status === "compartida") return t["w.compartidaCorta"];
  if (status === "completo") return t["w.completo"];
  return t["w.cerrado"];
}

function timeWord(status: AvailabilitySlot["status"], t: WidgetTexts) {
  if (status === "libre") return t["w.free"];
  if (status === "compartida") return t["w.compartida"];
  if (status === "completo") return t["w.completo"];
  if (status === "bloqueada") return t["w.cerrado"];
  return t["w.directo"];
}

function Check() {
  return (
    <svg className="ok" viewBox="0 0 84 84" fill="none" aria-hidden="true">
      <circle cx="42" cy="42" r="38" stroke="#8E5226" strokeWidth="3" />
      <path d="M26 43 L37 54 L58 32" stroke="#8E5226" strokeWidth="4" strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  );
}

const icsText = (s: string) => s.replace(/[\\;,]/g, (c) => `\\${c}`).replace(/\n/g, "\\n");
const icsDate = (d: Date) => d.toISOString().replace(/[-:]/g, "").replace(/\.\d{3}/, "");

/** .ics armado en el navegador: "El Muro · mesa para {n}", 2 h, con la dirección (EXPERIENCE.md). */
function downloadIcs(r: BookingTicket, title: string, address: string) {
  const start = instant(r.date, r.time);
  const end = new Date(start.getTime() + 2 * 60 * 60 * 1000);
  const ics = [
    "BEGIN:VCALENDAR",
    "VERSION:2.0",
    "PRODID:-//El Muro//Reservas//ES",
    "BEGIN:VEVENT",
    `UID:${r.id}@el-muro`,
    `DTSTAMP:${icsDate(new Date())}`,
    `DTSTART:${icsDate(start)}`,
    `DTEND:${icsDate(end)}`,
    `SUMMARY:${icsText(title)}`,
    `LOCATION:${icsText(address)}`,
    `URL:${r.cancelLink}`,
    "END:VEVENT",
    "END:VCALENDAR",
  ].join("\r\n");
  const url = URL.createObjectURL(new Blob([ics], { type: "text/calendar;charset=utf-8" }));
  const a = document.createElement("a");
  a.href = url;
  a.download = "el-muro.ics";
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

type PropsTicket = {
  booking: BookingTicket;
  t: WidgetTexts;
  intlLocale: string;
  whatsapp: string;
  map: string;
  address: string;
  titleRef: React.RefObject<HTMLHeadingElement | null>;
  /** Sin JS no hay calendario ni "otra reserva" (se recarga la página). */
  anotherBooking?: () => void;
};

/** El ticket dice lo mismo que el mail de confirmación (AD-6). Nunca el número de mesa. */
function Ticket({ booking: r, t, intlLocale, whatsapp, map, address, titleRef, anotherBooking }: PropsTicket) {
  const long = formatDate(r.date, intlLocale, { weekday: "long", day: "numeric", month: "long" }).replace(",", "");
  const today = chaltenDate(new Date());
  const title = r.date === today ? t["t.okHoy"] : r.date === addDays(today, 1) ? t["t.okManana"] : fill(t["t.okDia"], { dia: long });
  const partySize = `${r.partySize} ${r.partySize === 1 ? t["w.p1"] : t["w.pn"]}`;
  const wa = linkWa(whatsapp, fill(t["wa.tengo"], { dia: long, hora: r.time, nombre: r.name }));
  return (
    <div className="ticket ticket-ok">
      <Check />
      <h3 tabIndex={-1} ref={titleRef}>
        {emphasis(title)}
      </h3>
      <dl className="t-datos">
        <dt>{t["t.dia"]}</dt>
        <dd>{long}</dd>
        <dt>{t["t.hora"]}</dt>
        <dd>{r.time}</dd>
        <dt>{t["t.mesa"]}</dt>
        <dd>{r.shared ? `${partySize} · ${t["w.compartida"]}` : partySize}</dd>
        <dt>{t["t.nombre"]}</dt>
        <dd>{r.name}</dd>
      </dl>
      <p className="t-tol">{t["t.tolerancia"]}</p>
      {r.shared && (
        <div className="t-comp">
          {/* eslint-disable-next-line @next/next/no-img-element -- la foto ya está optimizada (scripts/optimize-images.mjs) */}
          {r.photo ? <img src={r.photo} alt="" width={84} height={63} /> : null}
          <span>{t["t.compartida"]}</span>
        </div>
      )}
      <div className="t-acc">
        {anotherBooking && (
          <button type="button" onClick={() => downloadIcs(r, fill(t["t.ics"], { n: r.partySize }), address)}>
            {t["t.calendario"]}
          </button>
        )}
        <a href={map} target="_blank" rel="noopener">
          {t["t.llegar"]}
          <span className="sr-only"> {t["w.abreMapa"]}</span>
        </a>
        <a href={wa} target="_blank" rel="noopener">
          {t["t.whatsapp"]}
          <span className="sr-only"> {t["w.abreWa"]}</span>
        </a>
      </div>
      <p className="t-mail">{fill(t["t.mail"], { mail: r.email })}</p>
      <div className="t-pie">
        <a className="t-cancel" href={r.cancelLink}>
          {t["t.cancelar"]}
        </a>
        {anotherBooking && (
          <button type="button" className="t-otra" onClick={anotherBooking}>
            {t["t.again"]}
          </button>
        )}
      </div>
    </div>
  );
}
