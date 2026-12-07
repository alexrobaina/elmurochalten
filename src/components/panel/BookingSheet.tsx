"use client";
// La hoja de una reserva (EXPERIENCE.md, Hoja de acciones y Deshacer). Encabezado con nombre, personas, hora,
// mesa, origen, idioma y la nota con su `lang`. Las acciones, en el orden del documento, quedan congeladas
// mientras la hoja está abierta. Cambiar mesa, Editar y Cancelar reemplazan el contenido, con "Volver".
import { useState } from "react";
import { accionEditar, accionEstado, accionLiberar, accionLlegada } from "@/app/(panel)/panel/actions";
import type { DetallePanel } from "@/features/bookings/table-choice";
import { esDeServicio } from "@/features/bookings/table-choice";
import { bloqueada, mesasDe } from "@/features/bookings/tables";
import type { ReservaPanel } from "@/features/bookings/panel";
import { mesasTexto, personasTexto, type ItemReserva } from "@/features/bookings/board";
import type { Reserva } from "@/features/bookings/types";
import { linkWhatsappCliente, type EventoWhatsapp } from "@/features/bookings/whatsapp";
import { FormReserva } from "./BookingForm";
import { Hoja } from "./Sheet";
import { usePanel } from "./PanelClient";
import { SelectorMesas } from "./TablePicker";
import { IDIOMA_NOMBRE, textoError } from "./texts";
import { snapshotDe, type ContextoPanel } from "./types";

export type VistaHoja = "acciones" | "mesa" | "editar" | "cancelar" | "restaurar";

type Accion = { etiqueta: string; nota?: string; fn?: () => void; href?: string; principal?: boolean; peligro?: boolean };

const Mesa = (r: Pick<Reserva, "mesaId">) => mesasTexto(r).replace(/^m/, "M");

export function HojaReserva({
  item,
  contexto,
  vistaInicial = "acciones",
  volverA,
  onCerrar,
  abrir,
}: {
  item: ItemReserva;
  contexto: ContextoPanel;
  vistaInicial?: VistaHoja;
  volverA?: string;
  onCerrar: () => void;
  /** Vuelve a abrir la hoja de una reserva (desde un toast de deshacer que falló). */
  abrir: (item: ItemReserva, vista: VistaHoja) => void;
}) {
  const { ejecutar, avisar } = usePanel();
  const [vista, setVista] = useState<VistaHoja>(vistaInicial);
  const [mensaje, setMensaje] = useState<string | null>(null);
  const [enviando, setEnviando] = useState(false);
  const r = item.reserva;
  const ahora = new Date(contexto.ahora);
  const deServicio = esDeServicio(r.fecha, ahora);
  const mesa = Mesa(r);

  const correr = async <T,>(p: () => Promise<{ ok: true; data: T } | { ok: false; error: Parameters<typeof textoError>[0]; detalle?: DetallePanel }>, contexto2: Parameters<typeof textoError>[2] = "otro") => {
    if (enviando) return null;
    setEnviando(true);
    setMensaje(null);
    const res = await ejecutar(p());
    setEnviando(false);
    if (!res.ok) {
      if (res.error !== "servicio_no_disponible" && res.error !== "ocupado_reintentar" && res.error !== "sesion_vencida") setMensaje(textoError(res.error, res.detalle, contexto2));
      return null;
    }
    return res.data;
  };

  /** Deshacer desde el toast: si falla, el toast explica y ofrece Cambiar mesa. */
  const deshacer = (nombre: string, fn: () => Promise<{ ok: true; data: ReservaPanel } | { ok: false; error: Parameters<typeof textoError>[0]; detalle?: DetallePanel }>, despues?: (d: ReservaPanel) => void) => ({
    etiqueta: "Deshacer",
    nombre: `Deshacer: ${nombre}`,
    fn: async () => {
      const res = await ejecutar(fn());
      if (res.ok) {
        despues?.(res.data);
        return;
      }
      if (res.error === "sin_cupo" || res.error === "grupo_grande") {
        avisar({
          texto: textoError(res.error, res.detalle, "deshacer"),
          prioridad: true,
          accion: { etiqueta: "Cambiar mesa", nombre: `Cambiar mesa de ${r.nombre}`, fn: () => abrir({ ...item, reserva: { ...r, estado: "no_vino" } }, "restaurar") },
        });
      } else if (res.error !== "servicio_no_disponible" && res.error !== "ocupado_reintentar" && res.error !== "sesion_vencida") {
        avisar({ texto: textoError(res.error, res.detalle), prioridad: true });
      }
    },
  });

  const conflictoAlDeshacer = (d: ReservaPanel) => {
    if (d.conflicto) avisar({ texto: `${Mesa(d.reserva)} quedó para revisar: la tiene otra reserva.`, prioridad: true });
  };

  async function llegaron() {
    const d = await correr(() => accionLlegada(r.id, false));
    if (!d) return;
    onCerrar();
    const t = `${r.nombre} llegaron · ${mesasTexto(r)}`;
    avisar({ texto: t, prioridad: true, accion: deshacer(t, () => accionLlegada(r.id, true)) });
  }
  async function liberada() {
    const d = await correr(() => accionLiberar(r.id, false));
    if (!d) return;
    onCerrar();
    const t = `${mesa} liberada`;
    avisar({ texto: t, prioridad: true, accion: deshacer(t, () => accionLiberar(r.id, true), conflictoAlDeshacer) });
  }
  async function noVino() {
    const d = await correr(() => accionEstado(r.id, "no_vino"));
    if (!d) return;
    onCerrar();
    const t = `${r.nombre} no vino · ${mesasTexto(r)} libre`;
    avisar({ texto: t, prioridad: true, accion: deshacer(t, () => accionEstado(r.id, "confirmada"), (x) => x.mesaCambio && avisar({ texto: `Ahora es la ${mesasTexto(x.reserva)}` })) });
  }
  async function simple(fn: () => ReturnType<typeof accionLlegada>, texto: (d: ReservaPanel) => string, extra?: (d: ReservaPanel) => void) {
    const d = await correr(fn);
    if (!d) return;
    onCerrar();
    avisar({ texto: texto(d) });
    extra?.(d);
  }
  async function restaurar(eleccion: { mesaIds?: string[]; forzar?: boolean } = {}) {
    const d = await correr(() => accionEstado(r.id, "confirmada", eleccion), "deshacer");
    if (!d) {
      if (vista !== "restaurar") setVista("restaurar");
      return;
    }
    onCerrar();
    // Restaurar no manda mail: el toast ofrece el WhatsApp de confirmación.
    avisar({
      texto: `${r.nombre} vuelve a estar confirmada · ${mesasTexto(d.reserva)}`,
      enlace: { etiqueta: "WhatsApp", href: linkWhatsappCliente("confirmacion", d.reserva, contexto.tolerancia) },
    });
  }

  const evento: EventoWhatsapp = r.estado === "cancelada" ? "cancelacion" : bloqueada(contexto.bloqueos, r.fecha, r.hora) ? "cerrado" : "confirmacion";
  const whatsapp: Accion = { etiqueta: "Escribir por WhatsApp", nota: `en ${IDIOMA_NOMBRE[r.idioma]}`, href: linkWhatsappCliente(evento, r, contexto.tolerancia) };
  const cambiarMesa: Accion = { etiqueta: "Cambiar mesa", fn: () => setVista("mesa") };
  const editar: Accion = { etiqueta: "Editar", fn: () => setVista("editar") };
  const cancelar: Accion = { etiqueta: "Cancelar reserva", peligro: true, fn: () => setVista("cancelar") };

  // El orden se arma una vez, al abrir: queda congelado mientras la hoja está abierta.
  const [acciones] = useState<Accion[]>(() => {
    if (r.estado === "cancelada") return [{ etiqueta: "Restaurar", nota: "sin mail", principal: true, fn: () => void restaurar() }, whatsapp];
    if (r.estado === "no_vino") return [{ etiqueta: "Sí vino", principal: true, fn: () => void restaurar() }, whatsapp];
    const resto = [whatsapp, cambiarMesa, editar, cancelar];
    if (!deServicio) return resto;
    if (r.liberadaEn) return [{ etiqueta: "Volver a ocupar la mesa", principal: true, fn: () => void simple(() => accionLiberar(r.id, true), (d) => `${Mesa(d.reserva)} ocupada de nuevo`, conflictoAlDeshacer) }, ...resto];
    if (r.llegoEn)
      return [
        { etiqueta: "Mesa liberada", nota: `libera la ${mesasTexto(r)}`, principal: true, fn: () => void liberada() },
        { etiqueta: "Deshacer llegaron", fn: () => void simple(() => accionLlegada(r.id, true), () => `${r.nombre}: se deshizo Llegaron`) },
        ...resto,
      ];
    const llegaronA: Accion = { etiqueta: "Llegaron", fn: () => void llegaron() };
    const noVinoA: Accion = { etiqueta: "No vino", nota: `libera la ${mesasTexto(r)}`, fn: () => void noVino() };
    // Pasada la tolerancia, No vino sube al primer lugar.
    return item.tolerancia ? [{ ...noVinoA, principal: true }, llegaronA, ...resto] : [{ ...llegaronA, principal: true }, noVinoA, ...resto];
  });

  const titulo = vista === "mesa" ? `Cambiar mesa · ${r.nombre}` : vista === "editar" ? `Editar · ${r.nombre}` : vista === "restaurar" ? `Elegir mesa · ${r.nombre}` : `${r.nombre} · ${personasTexto(r.personas)}`;
  const meta = (
    <>
      <p className="pn-hoja-meta">
        {r.hora} · {mesa} · {r.origen === "web" ? "reservó por la web" : "cargada en el panel"} · {IDIOMA_NOMBRE[r.idioma]}
        {r.forzada ? " · forzada" : ""}
      </p>
      {r.nota ? (
        <p className="pn-hoja-nota">
          Nota: <span lang={r.idioma}>«{r.nota}»</span>
        </p>
      ) : null}
      {vista === "acciones" && item.estado !== "confirmada" ? <span className={`pn-marca pn-marca-${item.estado}`}>{item.texto}</span> : null}
    </>
  );

  return (
    <Hoja titulo={titulo} subtitulo={vista === "acciones" ? meta : null} onCerrar={onCerrar} volverA={volverA} vista={vista}>
      {mensaje ? (
        <p className="pn-mensaje" role="alert">
          {mensaje}
        </p>
      ) : null}
      {vista === "acciones" ? (
        <ul className="pn-acciones">
          {acciones.map((a) => (
            <li key={a.etiqueta}>
              {a.href ? (
                <a className="pn-accion" href={a.href} target="_blank" rel="noreferrer">
                  {a.etiqueta}
                  <small>
                    {a.nota}
                    <span className="sr-only"> (se abre en WhatsApp)</span>
                  </small>
                </a>
              ) : (
                <button type="button" className={`pn-accion${a.principal ? " pn-accion-principal" : ""}${a.peligro ? " pn-accion-peligro" : ""}`} aria-disabled={enviando || undefined} onClick={a.fn}>
                  {a.etiqueta}
                  {a.nota ? <small>{a.nota}</small> : null}
                </button>
              )}
            </li>
          ))}
        </ul>
      ) : null}

      {vista === "mesa" || vista === "restaurar" ? (
        <ElegirMesa
          reserva={r}
          contexto={contexto}
          enviando={enviando}
          onVolver={vista === "mesa" ? () => setVista("acciones") : undefined}
          onElegir={async (ids, forzar) => {
            if (vista === "restaurar") return restaurar({ mesaIds: ids, forzar });
            const d = await correr(() => accionEditar(r.id, { mesaIds: ids, forzar }), "editar");
            if (!d) return;
            onCerrar();
            avisar({ texto: d.mesaCambio ? `Ahora es la ${mesasTexto(d.reserva)}${d.reserva.forzada ? " (forzada)" : ""}` : "La mesa no cambió." });
          }}
        />
      ) : null}

      {vista === "editar" ? (
        <FormReserva
          modo="editar"
          contexto={contexto}
          reserva={r}
          onVolver={() => setVista("acciones")}
          onGuardado={(d) => {
            onCerrar();
            avisar({ texto: d.mailEnviado === null ? "Reserva actualizada." : d.mailEnviado ? "Reserva actualizada · le mandamos el mail del cambio" : "Reserva actualizada · no pudimos mandar el mail (queda en Avisos)" });
            if (d.mesaCambio) avisar({ texto: `Ahora es la ${mesasTexto(d.reserva)}` });
          }}
        />
      ) : null}

      {vista === "cancelar" ? (
        <div className="pn-confirmar">
          <p>
            ¿Cancelamos la reserva de {r.nombre}, {personasTexto(r.personas)}, {r.hora}? Le mandamos el mail de cancelación.
          </p>
          <div className="pn-fila-botones">
            <button
              type="button"
              className="pn-boton pn-boton-peligro"
              aria-disabled={enviando || undefined}
              onClick={() => void simple(() => accionEstado(r.id, "cancelada"), (d) => (d.mailEnviado === false ? "Reserva cancelada · no pudimos mandar el mail (queda en Avisos)" : "Reserva cancelada · le mandamos el mail"))}
            >
              Cancelar reserva
            </button>
            <button type="button" className="pn-boton pn-boton-claro" onClick={() => setVista("acciones")}>
              Volver
            </button>
          </div>
        </div>
      ) : null}
    </Hoja>
  );
}

/** Cambiar mesa (y elegir mesa al restaurar sin lugar): el selector, con "Elegir" y "Forzar". */
function ElegirMesa({
  reserva: r,
  contexto,
  enviando,
  onVolver,
  onElegir,
}: {
  reserva: Reserva;
  contexto: ContextoPanel;
  enviando: boolean;
  onVolver?: () => void;
  onElegir: (ids: string[], forzar: boolean) => void;
}) {
  const [elegidas, setElegidas] = useState<string[]>([]);
  const snap = snapshotDe(contexto, r.id);
  const id = `mesas-${r.id}`;
  return (
    <div className="pn-elegir">
      <p id={id} className="pn-ayuda">
        {personasTexto(r.personas)} a las {r.hora}. Ahora: {mesasDe(r).length ? mesasTexto(r) : "sin mesa"}.
      </p>
      <SelectorMesas fecha={r.fecha} hora={r.hora} personas={r.personas} snap={snap} elegidas={elegidas} onCambiar={setElegidas} idLeyenda={id} />
      <div className="pn-fila-botones">
        <button type="button" className="pn-boton pn-boton-principal" aria-disabled={!elegidas.length || enviando || undefined} onClick={() => elegidas.length && onElegir(elegidas, false)}>
          Elegir{elegidas.length ? ` ${mesasTexto({ mesaId: elegidas.join(",") })}` : " una mesa"}
        </button>
        {elegidas.length ? (
          <button type="button" className="pn-boton pn-boton-claro" aria-disabled={enviando || undefined} onClick={() => onElegir(elegidas, true)}>
            Forzar
          </button>
        ) : null}
        {onVolver ? (
          <button type="button" className="pn-boton pn-boton-claro" onClick={onVolver}>
            Volver
          </button>
        ) : null}
      </div>
    </div>
  );
}
