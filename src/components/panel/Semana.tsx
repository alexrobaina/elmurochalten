"use client";
// Semana (EXPERIENCE.md, Flujo 5): los próximos días con un interruptor para abrir y cerrar cada uno, "Abrir estas
// horas" en los días parciales, y los formularios de cerrar varios días y cerrar unas horas. Si lo que se cierra
// tiene reservas confirmadas, una hoja las lista con su WhatsApp de día cerrado y pide "Cerrar igual". Las
// reservas no se cancelan solas: pasan a Avisos.
import { useState } from "react";
import { accionAbrirDia, accionAbrirHoras, accionCerrar, accionCerrarDia } from "@/app/(panel)/panel/acciones";
import { horasDelDia } from "@/features/reservas/contrato";
import { bloqueoCubre } from "@/features/reservas/mesas";
import { personasTexto, type DiaSemana } from "@/features/reservas/tablero";
import type { Reserva } from "@/features/reservas/tipos";
import { linkWhatsappCliente } from "@/features/reservas/whatsapp";
import { diaSemana } from "@/lib/fechas";
import { Hoja } from "./Hoja";
import { usePanel } from "./PanelCliente";
import { IDIOMA_NOMBRE, fechaLarga, fechaLargaMinuscula, textoError } from "./textos";
import type { ContextoPanel } from "./tipos";

type Cierre = { desde: string; hasta: string; horaDesde?: string; horaHasta?: string; motivo?: string };
type HojaSemana = { tipo: "confirmar"; cierre: Cierre; reservas: Reserva[]; volverA: string } | { tipo: "dias" | "horas"; volverA: string };

const idSwitch = (fecha: string) => `dia-${fecha}`;

export function Semana({ dias, contexto }: { dias: DiaSemana[]; contexto: ContextoPanel }) {
  const { ejecutar, avisar } = usePanel();
  const [hoja, setHoja] = useState<HojaSemana | null>(null);
  const [enviando, setEnviando] = useState<string | null>(null);
  const [mensaje, setMensaje] = useState<string | null>(null);

  const afectadas = (c: Cierre) =>
    contexto.reservas.filter((r) => r.estado === "confirmada" && bloqueoCubre({ ...c, id: "", estado: "activo" }, r.fecha, r.hora)).sort((a, b) => (a.fecha + a.hora).localeCompare(b.fecha + b.hora));

  async function cerrar(c: Cierre, confirmado: boolean, volverA: string) {
    const lista = afectadas(c);
    if (lista.length && !confirmado) return setHoja({ tipo: "confirmar", cierre: c, reservas: lista, volverA });
    setEnviando(volverA);
    setMensaje(null);
    const esDia = c.desde === c.hasta && !c.horaDesde;
    const r = await ejecutar(esDia ? accionCerrarDia(c.desde, c.motivo) : accionCerrar(c));
    setEnviando(null);
    if (!r.ok) {
      if (r.error === "datos_invalidos") setMensaje(textoError(r.error, r.detalle));
      return false;
    }
    setHoja(null);
    const texto = esDia ? `${fechaLarga(c.desde)}: cerrado` : c.horaDesde ? `${fechaLarga(c.desde)}: horas cerradas` : `Cerrado del ${fechaLargaMinuscula(c.desde)} al ${fechaLargaMinuscula(c.hasta)}`;
    avisar({ texto: lista.length ? `${texto}. Las reservas siguen en Avisos.` : texto });
    return true;
  }

  async function abrir(fecha: string) {
    setEnviando(idSwitch(fecha));
    const r = await ejecutar(accionAbrirDia(fecha));
    setEnviando(null);
    if (r.ok) avisar({ texto: `${fechaLarga(fecha)}: abierto` });
  }

  async function abrirHoras(id: string, fecha: string) {
    setEnviando(id);
    const r = await ejecutar(accionAbrirHoras(id));
    setEnviando(null);
    if (r.ok) avisar({ texto: `${fechaLarga(fecha)}: horas abiertas` });
  }

  return (
    <>
      <div className="pn-fila-botones pn-semana-botones">
        <button type="button" id="cerrar-dias" className="pn-boton pn-boton-claro" onClick={() => setHoja({ tipo: "dias", volverA: "cerrar-dias" })}>
          Cerrar varios días
        </button>
        <button type="button" id="cerrar-horas" className="pn-boton pn-boton-claro" onClick={() => setHoja({ tipo: "horas", volverA: "cerrar-horas" })}>
          Cerrar unas horas
        </button>
      </div>
      <ul className="pn-semana">
        {dias.map((d) => {
          const nombre = fechaLarga(d.fecha);
          const abierto = d.estado === "abierto" || d.estado === "parcial";
          const ocupado = enviando === idSwitch(d.fecha);
          return (
            <li key={d.fecha} className={`pn-dia pn-dia-${d.estado}`}>
              <div className="pn-dia-texto">
                <span className="pn-dia-nombre" id={`${idSwitch(d.fecha)}-nombre`}>
                  {nombre}
                </span>
                {/* La palabra abierto / cerrado va junto al interruptor; acá, el motivo y las reservas. */}
                {d.estado === "no_abre" || d.motivo || d.reservas.length ? (
                  <span className="pn-dia-estado">
                    {[d.estado === "no_abre" ? "no abre en la planilla" : d.motivo, d.reservas.length ? `${d.reservas.length} ${d.reservas.length === 1 ? "reserva" : "reservas"}` : ""]
                      .filter(Boolean)
                      .join(" · ")}
                  </span>
                ) : null}
                {d.horasCerradas.map((h) => (
                  <span key={h.id} className="pn-dia-horas">
                    {h.texto}
                    {h.motivo ? ` · ${h.motivo}` : ""}
                    <button type="button" id={h.id} className="pn-link-boton" aria-disabled={enviando === h.id || undefined} onClick={() => enviando !== h.id && void abrirHoras(h.id, d.fecha)}>
                      Abrir estas horas<span className="sr-only"> del {fechaLargaMinuscula(d.fecha)}</span>
                    </button>
                  </span>
                ))}
              </div>
              {d.estado !== "no_abre" ? (
                <div className="pn-interruptor-caja">
                  <span className="pn-interruptor-texto" aria-hidden="true">
                    {ocupado ? "…" : abierto ? "abierto" : "cerrado"}
                  </span>
                  <button
                    type="button"
                    role="switch"
                    id={idSwitch(d.fecha)}
                    className="pn-interruptor"
                    aria-checked={abierto}
                    aria-labelledby={`${idSwitch(d.fecha)}-nombre`}
                    aria-disabled={ocupado || undefined}
                    onClick={() => {
                      if (ocupado) return;
                      if (abierto) void cerrar({ desde: d.fecha, hasta: d.fecha }, false, idSwitch(d.fecha));
                      else void abrir(d.fecha);
                    }}
                  />
                </div>
              ) : null}
            </li>
          );
        })}
      </ul>

      {hoja?.tipo === "confirmar" ? (
        <Hoja titulo={tituloCierre(hoja.cierre)} onCerrar={() => setHoja(null)} volverA={hoja.volverA}>
          <p className="pn-confirmar-texto">
            {hoja.reservas.length === 1 ? "Hay 1 reserva confirmada." : `Hay ${hoja.reservas.length} reservas confirmadas.`} No se cancelan solas: escribiles desde acá y quedan en Avisos hasta que las canceles.
          </p>
          <ul className="pn-afectadas">
            {hoja.reservas.map((r) => (
              <li key={r.id}>
                <span>
                  <b>{r.nombre}</b> · {personasTexto(r.personas)} · {fechaLargaMinuscula(r.fecha)} {r.hora}
                </span>
                <a className="pn-boton pn-boton-claro pn-boton-chico" href={linkWhatsappCliente("cerrado", r, contexto.tolerancia)} target="_blank" rel="noreferrer">
                  WhatsApp<span className="sr-only"> a {r.nombre}, en {IDIOMA_NOMBRE[r.idioma]} (se abre en WhatsApp)</span>
                </a>
              </li>
            ))}
          </ul>
          {mensaje ? (
            <p className="pn-mensaje" role="alert">
              {mensaje}
            </p>
          ) : null}
          <div className="pn-fila-botones">
            <button type="button" className="pn-boton pn-boton-principal" aria-disabled={enviando !== null || undefined} onClick={() => enviando === null && void cerrar(hoja.cierre, true, hoja.volverA)}>
              {enviando !== null ? "Cerrando…" : "Cerrar igual"}
            </button>
            <button type="button" className="pn-boton pn-boton-claro" onClick={() => setHoja(null)}>
              Volver
            </button>
          </div>
        </Hoja>
      ) : null}

      {hoja?.tipo === "dias" || hoja?.tipo === "horas" ? (
        <Hoja titulo={hoja.tipo === "dias" ? "Cerrar varios días" : "Cerrar unas horas"} onCerrar={() => setHoja(null)} volverA={hoja.volverA}>
          <FormCierre
            tipo={hoja.tipo}
            contexto={contexto}
            mensaje={mensaje}
            enviando={enviando !== null}
            onVolver={() => setHoja(null)}
            onEnviar={(c) => void cerrar(c, false, hoja.volverA)}
          />
        </Hoja>
      ) : null}
    </>
  );
}

const tituloCierre = (c: Cierre) =>
  c.horaDesde ? `Cerrar el ${fechaLargaMinuscula(c.desde)} de ${c.horaDesde} a ${c.horaHasta}` : c.desde === c.hasta ? `Cerrar el ${fechaLargaMinuscula(c.desde)}` : `Cerrar del ${fechaLargaMinuscula(c.desde)} al ${fechaLargaMinuscula(c.hasta)}`;

/** Cerrar varios días (desde, hasta, motivo) o unas horas (día, desde la hora, hasta la hora, motivo). */
function FormCierre({
  tipo,
  contexto,
  mensaje,
  enviando,
  onVolver,
  onEnviar,
}: {
  tipo: "dias" | "horas";
  contexto: ContextoPanel;
  mensaje: string | null;
  enviando: boolean;
  onVolver: () => void;
  onEnviar: (c: Cierre) => void;
}) {
  const [desde, setDesde] = useState(contexto.hoy);
  const [hasta, setHasta] = useState(contexto.hoy);
  const horas = horasDelDia(contexto.horarios, diaSemana(desde));
  const [horaDesde, setHoraDesde] = useState("");
  const [horaHasta, setHoraHasta] = useState("");
  const [motivo, setMotivo] = useState("");
  const [error, setError] = useState<string | null>(null);
  // "Hasta la hora" es exclusiva (AD-19: hora_desde ≤ h < hora_hasta): se ofrecen las horas siguientes y el cierre.
  const hd = horas.includes(horaDesde) ? horaDesde : (horas[0] ?? "");
  const opcionesHasta = [...horas.filter((h) => h > hd), "23:59"];
  const hh = opcionesHasta.includes(horaHasta) ? horaHasta : opcionesHasta[0];
  const p = `cierre-${tipo}`;
  return (
    <form
      className="pn-form"
      noValidate
      onSubmit={(e) => {
        e.preventDefault();
        if (tipo === "dias" && hasta < desde) return setError("El último día tiene que ser igual o posterior al primero.");
        if (tipo === "horas" && !hd) return setError("Ese día no abre en la planilla.");
        setError(null);
        onEnviar(tipo === "dias" ? { desde, hasta, motivo: motivo || undefined } : { desde, hasta: desde, horaDesde: hd, horaHasta: hh, motivo: motivo || undefined });
      }}
    >
      <div className="pn-campos-fila">
        <div className="pn-campo">
          <label htmlFor={`${p}-desde`}>{tipo === "dias" ? "Desde" : "Día"}</label>
          <input id={`${p}-desde`} type="date" min={contexto.hoy} value={desde} onChange={(e) => (setDesde(e.target.value), hasta < e.target.value && setHasta(e.target.value))} />
        </div>
        {tipo === "dias" ? (
          <div className="pn-campo">
            <label htmlFor={`${p}-hasta`}>Hasta</label>
            <input id={`${p}-hasta`} type="date" min={desde} value={hasta} onChange={(e) => setHasta(e.target.value)} aria-invalid={error ? true : undefined} aria-describedby={error ? `${p}-error` : undefined} />
          </div>
        ) : (
          <>
            <div className="pn-campo">
              <label htmlFor={`${p}-hd`}>Desde la hora</label>
              <select id={`${p}-hd`} value={hd} onChange={(e) => setHoraDesde(e.target.value)}>
                {horas.map((h) => (
                  <option key={h}>{h}</option>
                ))}
              </select>
            </div>
            <div className="pn-campo">
              <label htmlFor={`${p}-hh`}>Hasta la hora</label>
              <select id={`${p}-hh`} value={hh} onChange={(e) => setHoraHasta(e.target.value)}>
                {opcionesHasta.map((h) => (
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
        <input id={`${p}-motivo`} value={motivo} maxLength={120} onChange={(e) => setMotivo(e.target.value)} />
      </div>
      {error || mensaje ? (
        <p className="pn-mensaje" role="alert" id={`${p}-error`}>
          {error ?? mensaje}
        </p>
      ) : null}
      <div className="pn-fila-botones">
        <button type="submit" className="pn-boton pn-boton-principal" aria-disabled={enviando || undefined}>
          {enviando ? "Cerrando…" : "Cerrar"}
        </button>
        <button type="button" className="pn-boton pn-boton-claro" onClick={onVolver}>
          Volver
        </button>
      </div>
    </form>
  );
}
