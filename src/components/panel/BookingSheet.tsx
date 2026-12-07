"use client";
// La hoja de una reserva (EXPERIENCE.md, Hoja de acciones y Deshacer). Encabezado con nombre, personas, hora,
// mesa, origen, idioma y la nota con su `lang`. Las acciones, en el orden del documento, quedan congeladas
// mientras la hoja está abierta. Cambiar mesa, Editar y Cancelar reemplazan el contenido, con "Volver".
import { useState } from "react";
import { editAction, statusAction, releaseAction, arrivalAction } from "@/app/(panel)/panel/actions";
import type { PanelErrorDetail } from "@/features/bookings/table-choice";
import { isInService } from "@/features/bookings/table-choice";
import { isClosed, tableIdsOf } from "@/features/bookings/tables";
import type { PanelBookingResult } from "@/features/bookings/panel";
import { tablesText, partySizeText, type BookingItem } from "@/features/bookings/board";
import type { Booking } from "@/features/bookings/types";
import { customerWhatsappLink, type WhatsappEvent } from "@/features/bookings/whatsapp";
import { BookingForm } from "./BookingForm";
import { Sheet } from "./Sheet";
import { usePanel } from "./PanelClient";
import { TablePicker } from "./TablePicker";
import { LOCALE_NAME, errorText } from "./texts";
import { snapshotOf, type PanelContext } from "./types";

export type SheetView = "acciones" | "mesa" | "editar" | "cancelar" | "restaurar";

type Action = { label: string; note?: string; fn?: () => void; href?: string; main?: boolean; danger?: boolean };

const TableLabel = (r: Pick<Booking, "tableId">) => tablesText(r).replace(/^m/, "M");

export function BookingSheet({
  item,
  context,
  initialView = "acciones",
  backTo,
  onClose,
  open,
}: {
  item: BookingItem;
  context: PanelContext;
  initialView?: SheetView;
  backTo?: string;
  onClose: () => void;
  /** Vuelve a abrir la hoja de una reserva (desde un toast de deshacer que falló). */
  open: (item: BookingItem, view: SheetView) => void;
}) {
  const { execute, notify } = usePanel();
  const [view, setView] = useState<SheetView>(initialView);
  const [message, setMessage] = useState<string | null>(null);
  const [sending, setSending] = useState(false);
  const r = item.booking;
  const now = new Date(context.now);
  const inService = isInService(r.date, now);
  const table = TableLabel(r);

  const run = async <T,>(p: () => Promise<{ ok: true; data: T } | { ok: false; error: Parameters<typeof errorText>[0]; detail?: PanelErrorDetail }>, context2: Parameters<typeof errorText>[2] = "otro") => {
    if (sending) return null;
    setSending(true);
    setMessage(null);
    const res = await execute(p());
    setSending(false);
    if (!res.ok) {
      if (res.error !== "servicio_no_disponible" && res.error !== "ocupado_reintentar" && res.error !== "sesion_vencida") setMessage(errorText(res.error, res.detail, context2));
      return null;
    }
    return res.data;
  };

  /** Deshacer desde el toast: si falla, el toast explica y ofrece Cambiar mesa. */
  const undo = (name: string, fn: () => Promise<{ ok: true; data: PanelBookingResult } | { ok: false; error: Parameters<typeof errorText>[0]; detail?: PanelErrorDetail }>, after?: (d: PanelBookingResult) => void) => ({
    label: "Deshacer",
    name: `Deshacer: ${name}`,
    fn: async () => {
      const res = await execute(fn());
      if (res.ok) {
        after?.(res.data);
        return;
      }
      if (res.error === "sin_cupo" || res.error === "grupo_grande") {
        notify({
          text: errorText(res.error, res.detail, "deshacer"),
          priority: true,
          action: { label: "Cambiar mesa", name: `Cambiar mesa de ${r.name}`, fn: () => open({ ...item, booking: { ...r, status: "no_vino" } }, "restaurar") },
        });
      } else if (res.error !== "servicio_no_disponible" && res.error !== "ocupado_reintentar" && res.error !== "sesion_vencida") {
        notify({ text: errorText(res.error, res.detail), priority: true });
      }
    },
  });

  const undoConflict = (d: PanelBookingResult) => {
    if (d.conflict) notify({ text: `${TableLabel(d.booking)} quedó para revisar: la tiene otra reserva.`, priority: true });
  };

  async function arrived() {
    const d = await run(() => arrivalAction(r.id, false));
    if (!d) return;
    onClose();
    const t = `${r.name} llegaron · ${tablesText(r)}`;
    notify({ text: t, priority: true, action: undo(t, () => arrivalAction(r.id, true)) });
  }
  async function released() {
    const d = await run(() => releaseAction(r.id, false));
    if (!d) return;
    onClose();
    const t = `${table} liberada`;
    notify({ text: t, priority: true, action: undo(t, () => releaseAction(r.id, true), undoConflict) });
  }
  async function noShow() {
    const d = await run(() => statusAction(r.id, "no_vino"));
    if (!d) return;
    onClose();
    const t = `${r.name} no vino · ${tablesText(r)} libre`;
    notify({ text: t, priority: true, action: undo(t, () => statusAction(r.id, "confirmada"), (x) => x.tableChanged && notify({ text: `Ahora es la ${tablesText(x.booking)}` })) });
  }
  async function simple(fn: () => ReturnType<typeof arrivalAction>, text: (d: PanelBookingResult) => string, extra?: (d: PanelBookingResult) => void) {
    const d = await run(fn);
    if (!d) return;
    onClose();
    notify({ text: text(d) });
    extra?.(d);
  }
  async function restore(choice: { tableIds?: string[]; force?: boolean } = {}) {
    const d = await run(() => statusAction(r.id, "confirmada", choice), "deshacer");
    if (!d) {
      if (view !== "restaurar") setView("restaurar");
      return;
    }
    onClose();
    // Restaurar no manda mail: el toast ofrece el WhatsApp de confirmación.
    notify({
      text: `${r.name} vuelve a estar confirmada · ${tablesText(d.booking)}`,
      link: { label: "WhatsApp", href: customerWhatsappLink("confirmacion", d.booking, context.grace) },
    });
  }

  const event: WhatsappEvent = r.status === "cancelada" ? "cancelacion" : isClosed(context.closures, r.date, r.time) ? "cerrado" : "confirmacion";
  const whatsapp: Action = { label: "Escribir por WhatsApp", note: `en ${LOCALE_NAME[r.locale]}`, href: customerWhatsappLink(event, r, context.grace) };
  const changeTable: Action = { label: "Cambiar mesa", fn: () => setView("mesa") };
  const edit: Action = { label: "Editar", fn: () => setView("editar") };
  const cancel: Action = { label: "Cancelar reserva", danger: true, fn: () => setView("cancelar") };

  // El orden se arma una vez, al abrir: queda congelado mientras la hoja está abierta.
  const [actions] = useState<Action[]>(() => {
    if (r.status === "cancelada") return [{ label: "Restaurar", note: "sin mail", main: true, fn: () => void restore() }, whatsapp];
    if (r.status === "no_vino") return [{ label: "Sí vino", main: true, fn: () => void restore() }, whatsapp];
    const rest = [whatsapp, changeTable, edit, cancel];
    if (!inService) return rest;
    if (r.releasedAt) return [{ label: "Volver a ocupar la mesa", main: true, fn: () => void simple(() => releaseAction(r.id, true), (d) => `${TableLabel(d.booking)} ocupada de nuevo`, undoConflict) }, ...rest];
    if (r.arrivedAt)
      return [
        { label: "Mesa liberada", note: `libera la ${tablesText(r)}`, main: true, fn: () => void released() },
        { label: "Deshacer llegaron", fn: () => void simple(() => arrivalAction(r.id, true), () => `${r.name}: se deshizo Llegaron`) },
        ...rest,
      ];
    const arrivedAt: Action = { label: "Llegaron", fn: () => void arrived() };
    const noShowAt: Action = { label: "No vino", note: `libera la ${tablesText(r)}`, fn: () => void noShow() };
    // Pasada la tolerancia, No vino sube al primer lugar.
    return item.grace ? [{ ...noShowAt, main: true }, arrivedAt, ...rest] : [{ ...arrivedAt, main: true }, noShowAt, ...rest];
  });

  const title = view === "mesa" ? `Cambiar mesa · ${r.name}` : view === "editar" ? `Editar · ${r.name}` : view === "restaurar" ? `Elegir mesa · ${r.name}` : `${r.name} · ${partySizeText(r.partySize)}`;
  const meta = (
    <>
      <p className="pn-hoja-meta">
        {r.time} · {table} · {r.source === "web" ? "reservó por la web" : "cargada en el panel"} · {LOCALE_NAME[r.locale]}
        {r.forced ? " · forzada" : ""}
      </p>
      {r.note ? (
        <p className="pn-hoja-nota">
          Nota: <span lang={r.locale}>«{r.note}»</span>
        </p>
      ) : null}
      {view === "acciones" && item.status !== "confirmada" ? <span className={`pn-marca pn-marca-${item.status}`}>{item.text}</span> : null}
    </>
  );

  return (
    <Sheet title={title} subtitle={view === "acciones" ? meta : null} onClose={onClose} backTo={backTo} view={view}>
      {message ? (
        <p className="pn-mensaje" role="alert">
          {message}
        </p>
      ) : null}
      {view === "acciones" ? (
        <ul className="pn-acciones">
          {actions.map((a) => (
            <li key={a.label}>
              {a.href ? (
                <a className="pn-accion" href={a.href} target="_blank" rel="noreferrer">
                  {a.label}
                  <small>
                    {a.note}
                    <span className="sr-only"> (se abre en WhatsApp)</span>
                  </small>
                </a>
              ) : (
                <button type="button" className={`pn-accion${a.main ? " pn-accion-principal" : ""}${a.danger ? " pn-accion-peligro" : ""}`} aria-disabled={sending || undefined} onClick={a.fn}>
                  {a.label}
                  {a.note ? <small>{a.note}</small> : null}
                </button>
              )}
            </li>
          ))}
        </ul>
      ) : null}

      {view === "mesa" || view === "restaurar" ? (
        <TableChoiceField
          booking={r}
          context={context}
          sending={sending}
          onBack={view === "mesa" ? () => setView("acciones") : undefined}
          onChoose={async (ids, force) => {
            if (view === "restaurar") return restore({ tableIds: ids, force });
            const d = await run(() => editAction(r.id, { tableIds: ids, force }), "editar");
            if (!d) return;
            onClose();
            notify({ text: d.tableChanged ? `Ahora es la ${tablesText(d.booking)}${d.booking.forced ? " (forzada)" : ""}` : "La mesa no cambió." });
          }}
        />
      ) : null}

      {view === "editar" ? (
        <BookingForm
          mode="editar"
          context={context}
          booking={r}
          onBack={() => setView("acciones")}
          onSaved={(d) => {
            onClose();
            notify({ text: d.mailSent === null ? "Reserva actualizada." : d.mailSent ? "Reserva actualizada · le mandamos el mail del cambio" : "Reserva actualizada · no pudimos mandar el mail (queda en Avisos)" });
            if (d.tableChanged) notify({ text: `Ahora es la ${tablesText(d.booking)}` });
          }}
        />
      ) : null}

      {view === "cancelar" ? (
        <div className="pn-confirmar">
          <p>
            ¿Cancelamos la reserva de {r.name}, {partySizeText(r.partySize)}, {r.time}? Le mandamos el mail de cancelación.
          </p>
          <div className="pn-fila-botones">
            <button
              type="button"
              className="pn-boton pn-boton-peligro"
              aria-disabled={sending || undefined}
              onClick={() => void simple(() => statusAction(r.id, "cancelada"), (d) => (d.mailSent === false ? "Reserva cancelada · no pudimos mandar el mail (queda en Avisos)" : "Reserva cancelada · le mandamos el mail"))}
            >
              Cancelar reserva
            </button>
            <button type="button" className="pn-boton pn-boton-claro" onClick={() => setView("acciones")}>
              Volver
            </button>
          </div>
        </div>
      ) : null}
    </Sheet>
  );
}

/** Cambiar mesa (y elegir mesa al restaurar sin lugar): el selector, con "Elegir" y "Forzar". */
function TableChoiceField({
  booking: r,
  context,
  sending,
  onBack,
  onChoose,
}: {
  booking: Booking;
  context: PanelContext;
  sending: boolean;
  onBack?: () => void;
  onChoose: (ids: string[], force: boolean) => void;
}) {
  const [chosen, setChosen] = useState<string[]>([]);
  const snap = snapshotOf(context, r.id);
  const id = `mesas-${r.id}`;
  return (
    <div className="pn-elegir">
      <p id={id} className="pn-ayuda">
        {partySizeText(r.partySize)} a las {r.time}. Ahora: {tableIdsOf(r).length ? tablesText(r) : "sin mesa"}.
      </p>
      <TablePicker date={r.date} time={r.time} partySize={r.partySize} snap={snap} chosen={chosen} onChange={setChosen} legendId={id} />
      <div className="pn-fila-botones">
        <button type="button" className="pn-boton pn-boton-principal" aria-disabled={!chosen.length || sending || undefined} onClick={() => chosen.length && onChoose(chosen, false)}>
          Elegir{chosen.length ? ` ${tablesText({ tableId: chosen.join(",") })}` : " una mesa"}
        </button>
        {chosen.length ? (
          <button type="button" className="pn-boton pn-boton-claro" aria-disabled={sending || undefined} onClick={() => onChoose(chosen, true)}>
            Forzar
          </button>
        ) : null}
        {onBack ? (
          <button type="button" className="pn-boton pn-boton-claro" onClick={onBack}>
            Volver
          </button>
        ) : null}
      </div>
    </div>
  );
}
