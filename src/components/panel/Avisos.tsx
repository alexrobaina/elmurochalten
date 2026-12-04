"use client";
// Avisos (EXPERIENCE.md): secciones fijas, en orden; las vacías no se muestran. Todo es derivado: lo único que
// se escribe es "Ya le avisé" (resolverAviso). Arriba, "Activar sonido" y "Actualizar datos".
import { useState } from "react";
import { accionActualizar, accionYaAvise } from "@/app/(panel)/panel/acciones";
import { horaDe, personasTexto, type Avisos as DatosAvisos } from "@/features/reservas/tablero";
import type { Reserva } from "@/features/reservas/tipos";
import { linkWhatsappCliente, type EventoWhatsapp } from "@/features/reservas/whatsapp";
import { usePanel } from "./PanelCliente";
import { IDIOMA_NOMBRE, diaRelativo } from "./textos";
import type { ContextoPanel } from "./tipos";

const EVENTO_MAIL: Record<string, string> = { confirmacion: "confirmación", modificacion: "cambio", cancelacion: "cancelación", recordatorio: "recordatorio" };
const PLANTILLA: Record<string, EventoWhatsapp> = { confirmacion: "confirmacion", modificacion: "modificacion", cancelacion: "cancelacion", recordatorio: "recordatorio" };

function Wa({ r, evento, tolerancia }: { r: Reserva; evento: EventoWhatsapp; tolerancia: number }) {
  return (
    <a className="pn-boton pn-boton-claro pn-boton-chico" href={linkWhatsappCliente(evento, r, tolerancia)} target="_blank" rel="noreferrer">
      Escribir por WhatsApp<span className="sr-only"> a {r.nombre}, en {IDIOMA_NOMBRE[r.idioma]} (se abre en WhatsApp)</span>
    </a>
  );
}

export function Avisos({ avisos, contexto }: { avisos: DatosAvisos; contexto: ContextoPanel }) {
  const { sonido, cambiarSonido, ejecutar, avisar } = usePanel();
  const [estado, setEstado] = useState<"" | "actualizando" | string>("");
  const [resueltos, setResueltos] = useState<string[]>([]);
  const hoy = contexto.hoy;
  const cuando = (r: Reserva) => `${diaRelativo(r.fecha, hoy)} ${r.hora}`;
  const mails = avisos.mails.filter((r) => !resueltos.includes(r.id));
  const vacio = !mails.length && !avisos.cerradas.length && !avisos.revisar.length && !avisos.problemas.length && !avisos.nuevas.length && !avisos.cancelaciones.length;

  async function actualizar() {
    setEstado("actualizando");
    const r = await ejecutar(accionActualizar());
    setEstado(r.ok ? `Datos al día · ${horaDe(r.data.hora)}` : "");
  }

  async function yaAvise(r: Reserva) {
    const res = await ejecutar(accionYaAvise(r.id));
    if (res.ok) {
      setResueltos((x) => [...x, r.id]);
      avisar({ texto: `${r.nombre}: aviso resuelto` });
    }
  }

  return (
    <>
      <div className="pn-fila-botones pn-avisos-controles">
        <button type="button" className="pn-boton pn-boton-claro" aria-pressed={sonido} onClick={() => cambiarSonido(!sonido)}>
          Sonido
        </button>
        <span className="pn-estado-datos" aria-hidden="true">
          {sonido ? "activado" : "apagado"}
        </span>
        <button type="button" className="pn-boton pn-boton-claro" aria-disabled={estado === "actualizando" || undefined} onClick={() => estado !== "actualizando" && void actualizar()}>
          {estado === "actualizando" ? "Actualizando…" : "Actualizar datos"}
        </button>
        <span className="pn-estado-datos" role="status">
          {estado && estado !== "actualizando" ? estado : ""}
        </span>
      </div>

      {vacio ? <p className="pn-vacio pn-todo-bien">Todo en orden.</p> : null}

      {mails.length ? (
        <section className="pn-seccion" aria-labelledby="av-mails">
          <h2 id="av-mails">Mails que fallaron</h2>
          <ul>
            {mails.map((r) => (
              <li key={r.id} className="pn-aviso-fila">
                <p>
                  No le llegó el mail a {r.nombre} ({EVENTO_MAIL[r.avisoError ?? ""] ?? r.avisoError}) · {cuando(r)}
                </p>
                <div className="pn-fila-botones">
                  <Wa r={r} evento={PLANTILLA[r.avisoError ?? ""] ?? "confirmacion"} tolerancia={contexto.tolerancia} />
                  <button type="button" className="pn-boton pn-boton-claro pn-boton-chico" onClick={() => void yaAvise(r)}>
                    Ya le avisé<span className="sr-only"> a {r.nombre}</span>
                  </button>
                </div>
              </li>
            ))}
          </ul>
        </section>
      ) : null}

      {avisos.cerradas.length ? (
        <section className="pn-seccion" aria-labelledby="av-cerradas">
          <h2 id="av-cerradas">Reservas en días u horarios cerrados</h2>
          <p className="pn-ayuda">No reciben recordatorio. Salen de la lista cuando las cancelás.</p>
          <ul>
            {avisos.cerradas.map((r) => (
              <li key={r.id} className="pn-aviso-fila">
                <p>
                  {r.nombre} · {personasTexto(r.personas)} · {cuando(r)}
                </p>
                <div className="pn-fila-botones">
                  <Wa r={r} evento="cerrado" tolerancia={contexto.tolerancia} />
                  <a className="pn-boton pn-boton-claro pn-boton-chico" href={`/panel?dia=${r.fecha}`}>
                    Ver el día<span className="sr-only"> de {r.nombre}</span>
                  </a>
                </div>
              </li>
            ))}
          </ul>
        </section>
      ) : null}

      {avisos.revisar.length ? (
        <section className="pn-seccion" aria-labelledby="av-revisar">
          <h2 id="av-revisar">Reservas para revisar</h2>
          <ul>
            {avisos.revisar.map((i) => (
              <li key={i.reserva.id} className="pn-aviso-fila">
                <p>
                  {i.reserva.nombre} · {cuando(i.reserva)} · <span className="pn-texto-alerta">{i.conflicto}</span>
                </p>
                <div className="pn-fila-botones">
                  <a className="pn-boton pn-boton-claro pn-boton-chico" href={`/panel?dia=${i.reserva.fecha}`}>
                    Ver el día<span className="sr-only"> de {i.reserva.nombre}</span>
                  </a>
                </div>
              </li>
            ))}
          </ul>
        </section>
      ) : null}

      {avisos.problemas.length ? (
        <section className="pn-seccion" aria-labelledby="av-filas">
          <h2 id="av-filas">Filas con problemas</h2>
          <p className="pn-ayuda">Se corrigen en la planilla. Mientras tanto, esas filas no se usan.</p>
          <ul>
            {avisos.problemas.map((p) => (
              <li key={p.clave} className="pn-aviso-fila">
                <p>{p.texto}</p>
              </li>
            ))}
          </ul>
        </section>
      ) : null}

      {avisos.nuevas.length ? (
        <section className="pn-seccion" aria-labelledby="av-nuevas">
          <h2 id="av-nuevas">Reservas nuevas · últimas 24 h</h2>
          <ul>
            {avisos.nuevas.map((r) => (
              <li key={r.id} className="pn-aviso-fila pn-aviso-simple">
                <p>
                  <b>{r.nombre}</b> · {personasTexto(r.personas)} · {cuando(r)} · {r.origen === "web" ? "web" : "panel"}
                  {r.estado !== "confirmada" ? ` · ${r.estado === "cancelada" ? "cancelada" : "no vino"}` : ""}
                </p>
              </li>
            ))}
          </ul>
        </section>
      ) : null}

      {avisos.cancelaciones.length ? (
        <section className="pn-seccion" aria-labelledby="av-canceladas">
          <h2 id="av-canceladas">Cancelaciones · últimas 24 h</h2>
          <ul>
            {avisos.cancelaciones.map((r) => (
              <li key={r.id} className="pn-aviso-fila pn-aviso-simple">
                <p>
                  <b>{r.nombre}</b> · {cuando(r)}
                </p>
              </li>
            ))}
          </ul>
        </section>
      ) : null}
    </>
  );
}
