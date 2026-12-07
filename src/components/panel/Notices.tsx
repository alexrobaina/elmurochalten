"use client";
// Avisos (EXPERIENCE.md): secciones fijas, en orden; las vacías no se muestran. Todo es derivado: lo único que
// se escribe es "Ya le avisé" (resolveNotice). Arriba, "Activar sonido" y "Actualizar datos".
import { useState } from "react";
import { reloadDataAction, alreadyNotifiedAction } from "@/app/(panel)/panel/actions";
import { timeOf, partySizeText, type NoticeSections } from "@/features/bookings/board";
import type { Booking } from "@/features/bookings/types";
import { customerWhatsappLink, type WhatsappEvent } from "@/features/bookings/whatsapp";
import { usePanel } from "./PanelClient";
import { LOCALE_NAME, relativeDay } from "./texts";
import type { PanelContext } from "./types";

const MAIL_EVENT: Record<string, string> = { confirmation: "confirmación", change: "cambio", cancellation: "cancelación", reminder: "recordatorio" };
const TEMPLATE: Record<string, WhatsappEvent> = { confirmation: "confirmacion", change: "modificacion", cancellation: "cancelacion", reminder: "recordatorio" };

function Wa({ r, event, grace }: { r: Booking; event: WhatsappEvent; grace: number }) {
  return (
    <a className="pn-boton pn-boton-claro pn-boton-chico" href={customerWhatsappLink(event, r, grace)} target="_blank" rel="noreferrer">
      Escribir por WhatsApp<span className="sr-only"> a {r.name}, en {LOCALE_NAME[r.locale]} (se abre en WhatsApp)</span>
    </a>
  );
}

export function Notices({ notices, context }: { notices: NoticeSections; context: PanelContext }) {
  const { sound, changeSound, execute, notify } = usePanel();
  const [status, setStatus] = useState<"" | "actualizando" | string>("");
  const [resolved, setResolved] = useState<string[]>([]);
  const today = context.today;
  const when = (r: Booking) => `${relativeDay(r.date, today)} ${r.time}`;
  const emails = notices.emails.filter((r) => !resolved.includes(r.id));
  const isEmpty = !emails.length && !notices.closed.length && !notices.review.length && !notices.problems.length && !notices.newBookings.length && !notices.cancellations.length;

  async function update() {
    setStatus("actualizando");
    const r = await execute(reloadDataAction());
    setStatus(r.ok ? `Datos al día · ${timeOf(r.data.time)}` : "");
  }

  async function alreadyNotified(r: Booking) {
    const res = await execute(alreadyNotifiedAction(r.id));
    if (res.ok) {
      setResolved((x) => [...x, r.id]);
      notify({ text: `${r.name}: aviso resuelto` });
    }
  }

  return (
    <>
      <div className="pn-fila-botones pn-avisos-controles">
        <button type="button" className="pn-boton pn-boton-claro" aria-pressed={sound} onClick={() => changeSound(!sound)}>
          Sonido
        </button>
        <span className="pn-estado-datos" aria-hidden="true">
          {sound ? "activado" : "apagado"}
        </span>
        <button type="button" className="pn-boton pn-boton-claro" aria-disabled={status === "actualizando" || undefined} onClick={() => status !== "actualizando" && void update()}>
          {status === "actualizando" ? "Actualizando…" : "Actualizar datos"}
        </button>
        <span className="pn-estado-datos" role="status">
          {status && status !== "actualizando" ? status : ""}
        </span>
      </div>

      {isEmpty ? <p className="pn-vacio pn-todo-bien">Todo en orden.</p> : null}

      {emails.length ? (
        <section className="pn-seccion" aria-labelledby="av-mails">
          <h2 id="av-mails">Mails que fallaron</h2>
          <ul>
            {emails.map((r) => (
              <li key={r.id} className="pn-aviso-fila">
                <p>
                  No le llegó el mail a {r.name} ({MAIL_EVENT[r.noticeError ?? ""] ?? r.noticeError}) · {when(r)}
                </p>
                <div className="pn-fila-botones">
                  <Wa r={r} event={TEMPLATE[r.noticeError ?? ""] ?? "confirmacion"} grace={context.grace} />
                  <button type="button" className="pn-boton pn-boton-claro pn-boton-chico" onClick={() => void alreadyNotified(r)}>
                    Ya le avisé<span className="sr-only"> a {r.name}</span>
                  </button>
                </div>
              </li>
            ))}
          </ul>
        </section>
      ) : null}

      {notices.closed.length ? (
        <section className="pn-seccion" aria-labelledby="av-cerradas">
          <h2 id="av-cerradas">Reservas en días u horarios cerrados</h2>
          <p className="pn-ayuda">No reciben recordatorio. Salen de la lista cuando las cancelás.</p>
          <ul>
            {notices.closed.map((r) => (
              <li key={r.id} className="pn-aviso-fila">
                <p>
                  {r.name} · {partySizeText(r.partySize)} · {when(r)}
                </p>
                <div className="pn-fila-botones">
                  <Wa r={r} event="cerrado" grace={context.grace} />
                  <a className="pn-boton pn-boton-claro pn-boton-chico" href={`/panel?dia=${r.date}`}>
                    Ver el día<span className="sr-only"> de {r.name}</span>
                  </a>
                </div>
              </li>
            ))}
          </ul>
        </section>
      ) : null}

      {notices.review.length ? (
        <section className="pn-seccion" aria-labelledby="av-revisar">
          <h2 id="av-revisar">Reservas para revisar</h2>
          <ul>
            {notices.review.map((i) => (
              <li key={i.booking.id} className="pn-aviso-fila">
                <p>
                  {i.booking.name} · {when(i.booking)} · <span className="pn-texto-alerta">{i.conflict}</span>
                </p>
                <div className="pn-fila-botones">
                  <a className="pn-boton pn-boton-claro pn-boton-chico" href={`/panel?dia=${i.booking.date}`}>
                    Ver el día<span className="sr-only"> de {i.booking.name}</span>
                  </a>
                </div>
              </li>
            ))}
          </ul>
        </section>
      ) : null}

      {notices.problems.length ? (
        <section className="pn-seccion" aria-labelledby="av-filas">
          <h2 id="av-filas">Filas con problemas</h2>
          <p className="pn-ayuda">Se corrigen en la planilla. Mientras tanto, esas filas no se usan.</p>
          <ul>
            {notices.problems.map((p) => (
              <li key={p.key} className="pn-aviso-fila">
                <p>{p.text}</p>
              </li>
            ))}
          </ul>
        </section>
      ) : null}

      {notices.newBookings.length ? (
        <section className="pn-seccion" aria-labelledby="av-nuevas">
          <h2 id="av-nuevas">Reservas nuevas · últimas 24 h</h2>
          <ul>
            {notices.newBookings.map((r) => (
              <li key={r.id} className="pn-aviso-fila pn-aviso-simple">
                <p>
                  <b>{r.name}</b> · {partySizeText(r.partySize)} · {when(r)} · {r.source === "web" ? "web" : "panel"}
                  {r.status !== "confirmada" ? ` · ${r.status === "cancelada" ? "cancelada" : "no vino"}` : ""}
                </p>
              </li>
            ))}
          </ul>
        </section>
      ) : null}

      {notices.cancellations.length ? (
        <section className="pn-seccion" aria-labelledby="av-canceladas">
          <h2 id="av-canceladas">Cancelaciones · últimas 24 h</h2>
          <ul>
            {notices.cancellations.map((r) => (
              <li key={r.id} className="pn-aviso-fila pn-aviso-simple">
                <p>
                  <b>{r.name}</b> · {when(r)}
                </p>
              </li>
            ))}
          </ul>
        </section>
      ) : null}
    </>
  );
}
