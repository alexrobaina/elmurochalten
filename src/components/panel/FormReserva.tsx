"use client";
// Formulario de Nueva y Editar (EXPERIENCE.md): personas sin tope, día, hora de Horarios, datos del cliente,
// idioma (solo en Nueva) y nota. Con personas, día y hora, propone una mesa con la misma lógica que el servidor
// (resolverMesa → asignarMesa canal panel) en una fila con "Cambiar". Los errores van debajo de cada campo y el
// foco va al primero.
import { useMemo, useRef, useState } from "react";
import { ulid } from "ulid";
import { accionEditar, accionNueva, type CodigoAccion, type RespuestaPanel } from "@/app/(panel)/panel/acciones";
import { horasDelDia } from "@/features/reservas/contrato";
import { resolverMesa, type DetallePanel } from "@/features/reservas/eleccion";
import { mesasDe } from "@/features/reservas/mesas";
import type { ReservaPanel } from "@/features/reservas/panel";
import { horaCorta, mesasTexto } from "@/features/reservas/tablero";
import type { Reserva } from "@/features/reservas/tipos";
import { linkWhatsappCliente } from "@/features/reservas/whatsapp";
import { diaSemana } from "@/lib/fechas";
import { IDIOMAS, type Idioma } from "@/lib/i18n";
import { usePanel } from "./PanelCliente";
import { SelectorMesas } from "./SelectorMesas";
import { DIA_CERRADO, IDIOMA_NOMBRE, IDIOMA_OPCION, resumenCampos, textoError } from "./textos";
import { snapshotDe, type ContextoPanel } from "./tipos";

const ERRORES: Record<string, string> = {
  fecha: "Elegí un día desde hoy.",
  hora: "Elegí una hora de la lista.",
  personas: "Escribí cuántas personas son.",
  nombre: "Escribí el nombre.",
  telefono: "Escribí el teléfono con código de país, por ejemplo +54 9 2962 12 3456.",
  email: "Escribí un mail válido: le mandamos la confirmación.",
  nota: "La nota es muy larga.",
  mesa: "Esa mesa ya no está en la planilla. Elegí otra.",
};
const ORDEN = ["personas", "fecha", "hora", "nombre", "telefono", "email", "nota", "mesa"];

type Props =
  | { modo: "nueva"; contexto: ContextoPanel; fechaInicial: string }
  | { modo: "editar"; contexto: ContextoPanel; reserva: Reserva; onGuardado: (r: ReservaPanel & { mailEnviado: boolean | null }) => void; onVolver: () => void };

export function FormReserva(props: Props) {
  const { contexto } = props;
  const inicial = props.modo === "editar" ? props.reserva : null;
  const { ejecutar } = usePanel();
  const [clave, setClave] = useState(() => ulid());
  const [personas, setPersonas] = useState(String(inicial?.personas ?? 2));
  const [fecha, setFecha] = useState(inicial?.fecha ?? (props.modo === "nueva" ? props.fechaInicial : contexto.hoy));
  const horas = useMemo(() => horasDelDia(contexto.horarios, diaSemana(fecha)), [contexto.horarios, fecha]);
  const [horaElegida, setHora] = useState(inicial?.hora ?? "");
  const hora = horas.includes(horaElegida) ? horaElegida : (inicial && fecha === inicial.fecha ? inicial.hora : (horas[0] ?? ""));
  const [nombre, setNombre] = useState(inicial?.nombre ?? "");
  const [telefono, setTelefono] = useState(inicial?.telefono ?? "");
  const [email, setEmail] = useState(inicial?.email ?? "");
  const [idioma, setIdioma] = useState<Idioma>(inicial?.idioma ?? "es");
  const [nota, setNota] = useState(inicial?.nota ?? "");
  const [elegidas, setElegidas] = useState<string[]>([]);
  const [selector, setSelector] = useState(false);
  const [errores, setErrores] = useState<Record<string, string>>({});
  const [mensaje, setMensaje] = useState<{ texto: string; forzable: boolean } | null>(null);
  const [enviando, setEnviando] = useState(false);
  const [guardada, setGuardada] = useState<{ reserva: Reserva; mail: boolean | null } | null>(null);
  const formRef = useRef<HTMLFormElement>(null);
  /** Datos del último intento que falló (para saber si un reintento es el mismo pedido). */
  const fallido = useRef<string | null>(null);
  const mensajeRef = useRef<HTMLParagraphElement>(null);
  const idf = props.modo === "editar" ? `ed-${inicial?.id}` : "nueva";

  // Vacío o 0 no es "1": se marca el campo al guardar. Para proponer mesa mientras se escribe, al menos 1.
  const personasValidas = Number.parseInt(personas, 10) || 0;
  const p = Math.max(1, personasValidas);
  const snap = snapshotDe(contexto, inicial?.id);
  const actual = inicial ? mesasDe(inicial) : [];
  const propuesta = hora ? resolverMesa(p, fecha, hora, {}, snap, actual) : null;
  const cambiaDia = inicial && fecha !== inicial.fecha && (inicial.llegoEn || inicial.liberadaEn);
  const verSelector = selector || elegidas.length > 0 || (propuesta !== null && !propuesta.ok && propuesta.error !== "dia_cerrado");

  const errorDe = (c: string) =>
    errores[c] ? (
      <p className="pn-error-campo" id={`${idf}-${c}-error`}>
        {errores[c]}
      </p>
    ) : null;
  const aria = (c: string, ayuda?: string) => ({
    "aria-invalid": errores[c] ? (true as const) : undefined,
    "aria-describedby": [ayuda, errores[c] ? `${idf}-${c}-error` : ""].filter(Boolean).join(" ") || undefined,
  });

  function mostrarCampos(campos: string[]) {
    const e = Object.fromEntries(campos.map((c) => [c, ERRORES[c] ?? "Revisá este dato."]));
    setErrores(e);
    setMensaje(campos.length > 1 ? { texto: resumenCampos(campos), forzable: false } : null);
    const primero = ORDEN.find((c) => e[c]);
    requestAnimationFrame(() => formRef.current?.querySelector<HTMLElement>(`[name="${primero}"]`)?.focus());
  }

  function mostrarError(error: CodigoAccion, detalle?: DetallePanel) {
    if (error === "datos_invalidos" && detalle?.campos?.length) return mostrarCampos(detalle.campos);
    const forzable = error === "sin_cupo" || error === "grupo_grande" || error === "mesa_ocupada";
    if (forzable) setSelector(true);
    setMensaje({ texto: textoError(error, detalle, props.modo === "nueva" ? "nueva" : "editar"), forzable });
    requestAnimationFrame(() => mensajeRef.current?.focus());
  }

  async function enviar(forzar: boolean) {
    if (enviando) return;
    const faltan = [personasValidas < 1 && "personas", !nombre.trim() && "nombre", !telefono.trim() && "telefono", !email.trim() && "email", !hora && "hora"].filter(Boolean) as string[];
    if (faltan.length) return mostrarCampos(faltan);
    setErrores({});
    setMensaje(null);
    setEnviando(true);
    const datos = { fecha, hora, personas: p, nombre, telefono, email, nota, mesaIds: elegidas.length ? elegidas : undefined, forzar: forzar || undefined };
    let r: RespuestaPanel<ReservaPanel & { mailEnviado: boolean | null }>;
    // La misma clave solo para reintentar el mismo pedido (respuesta perdida): si después de un intento fallido
    // cambió algún dato, es otro pedido y lleva otra clave (si no, el servidor lo toma por un duplicado distinto).
    const firma = JSON.stringify({ ...datos, idioma });
    let claveUsada = clave;
    if (props.modo === "nueva" && fallido.current !== null && fallido.current !== firma) {
      claveUsada = ulid();
      setClave(claveUsada);
    }
    if (props.modo === "nueva") r = await ejecutar(accionNueva({ ...datos, clave: claveUsada, idioma }));
    else {
      // Solo lo que cambió: un dato viejo que no se tocó (un teléfono cargado a mano) no frena la edición.
      const antes = props.reserva;
      const cambios = Object.fromEntries(
        Object.entries(datos).filter(([k, v]) => k === "mesaIds" || k === "forzar" || String(v ?? "") !== String((antes as Record<string, unknown>)[k] ?? "")),
      );
      r = await ejecutar(accionEditar(antes.id, cambios));
    }
    setEnviando(false);
    fallido.current = r.ok ? null : firma;
    if (!r.ok) return mostrarError(r.error, r.detalle);
    if (props.modo === "editar") return props.onGuardado(r.data);
    setGuardada({ reserva: r.data.reserva, mail: r.data.mailEnviado });
    setClave(ulid());
  }

  if (guardada) {
    const r = guardada.reserva;
    return (
      <div className="pn-guardada" role="status">
        <p className="pn-guardada-titulo" tabIndex={-1} ref={(el) => el?.focus()}>
          Reserva guardada · {mesasTexto(r).replace(/^m/, "M")}, {r.hora} · {guardada.mail === null ? "ya estaba cargada" : guardada.mail === false ? "no pudimos mandar el mail (queda en Avisos)" : "le mandamos el mail"}
        </p>
        <p className="pn-guardada-detalle">
          {r.nombre}, {r.personas} {r.personas === 1 ? "persona" : "personas"}
          {r.forzada ? " · forzada" : ""}
        </p>
        <div className="pn-fila-botones">
          <a className="pn-boton" href={linkWhatsappCliente("confirmacion", r, contexto.tolerancia)} target="_blank" rel="noreferrer">
            Escribir por WhatsApp<span className="pn-boton-nota"> en {IDIOMA_NOMBRE[r.idioma]}</span>
            <span className="sr-only"> (se abre en WhatsApp)</span>
          </a>
          <button
            type="button"
            className="pn-boton pn-boton-claro"
            onClick={() => {
              setGuardada(null);
              setNombre("");
              setTelefono("");
              setEmail("");
              setNota("");
              setElegidas([]);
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
        void enviar(false);
      }}
    >
      <div className="pn-campos-fila">
        <div className="pn-campo pn-campo-personas">
          <label htmlFor={`${idf}-personas`}>Personas</label>
          <div className="pn-stepper">
            <button type="button" aria-label="Una persona menos" onClick={() => setPersonas(String(Math.max(1, p - 1)))}>
              −
            </button>
            <input id={`${idf}-personas`} name="personas" inputMode="numeric" value={personas} onChange={(e) => setPersonas(e.target.value.replace(/\D/g, "").slice(0, 3))} {...aria("personas")} />
            <button type="button" aria-label="Una persona más" onClick={() => setPersonas(String(p + 1))}>
              +
            </button>
          </div>
          {errorDe("personas")}
        </div>
        <div className="pn-campo">
          <label htmlFor={`${idf}-fecha`}>Día</label>
          <input id={`${idf}-fecha`} name="fecha" type="date" min={contexto.hoy} value={fecha} onChange={(e) => setFecha(e.target.value)} {...aria("fecha", cambiaDia ? `${idf}-aviso-dia` : undefined)} />
          {errorDe("fecha")}
        </div>
        <div className="pn-campo">
          <label htmlFor={`${idf}-hora`}>Hora</label>
          <select id={`${idf}-hora`} name="hora" value={hora} onChange={(e) => setHora(e.target.value)} {...aria("hora")}>
            {horas.length ? horas.map((h) => <option key={h}>{h}</option>) : <option value="">Ese día no abre</option>}
          </select>
          {errorDe("hora")}
        </div>
      </div>
      {cambiaDia ? (
        <p className="pn-aviso" id={`${idf}-aviso-dia`} role="status">
          Cambiar el día borra Llegaron y Mesa liberada.
        </p>
      ) : null}

      <div className="pn-mesa-propuesta">
        <span id={`${idf}-mesa-leyenda`}>Mesa</span>
        {elegidas.length ? (
          <b>{mesasTexto({ mesaId: elegidas.join(",") }).replace(/^m/, "M")} · elegida</b>
        ) : propuesta?.ok ? (
          <b>
            {mesasTexto({ mesaId: propuesta.data.mesaId }).replace(/^m/, "M")}
            {inicial && propuesta.data.mesaId !== inicial.mesaId ? " · cambia" : ""}
            {propuesta.data.compartida ? " · compartida" : ""}
          </b>
        ) : propuesta && propuesta.error === "dia_cerrado" ? (
          <b className="pn-texto-alerta">día cerrado</b>
        ) : (
          <b className="pn-texto-alerta">sin mesa libre</b>
        )}
        <button type="button" className="pn-link-boton" aria-expanded={verSelector} onClick={() => (verSelector ? (setSelector(false), setElegidas([])) : setSelector(true))}>
          {verSelector ? "Usar la propuesta" : "Cambiar"}
        </button>
      </div>
      {propuesta && !propuesta.ok && !mensaje ? (
        <p className="pn-aviso" role="status">
          {propuesta.error === "dia_cerrado" ? DIA_CERRADO : textoError(propuesta.error, propuesta.detalle, props.modo === "nueva" ? "nueva" : "editar")}
        </p>
      ) : null}
      {verSelector && hora ? <SelectorMesas fecha={fecha} hora={hora} personas={p} snap={snap} elegidas={elegidas} onCambiar={setElegidas} idLeyenda={`${idf}-mesa-leyenda`} /> : null}

      <div className="pn-campo">
        <label htmlFor={`${idf}-nombre`}>Nombre</label>
        <input id={`${idf}-nombre`} name="nombre" autoComplete="off" value={nombre} onChange={(e) => setNombre(e.target.value)} {...aria("nombre")} />
        {errorDe("nombre")}
      </div>
      <div className="pn-campo">
        <label htmlFor={`${idf}-telefono`}>Teléfono</label>
        <input id={`${idf}-telefono`} name="telefono" type="tel" inputMode="tel" autoComplete="off" value={telefono} onChange={(e) => setTelefono(e.target.value)} {...aria("telefono", `${idf}-tel-ayuda`)} />
        <p className="pn-ayuda" id={`${idf}-tel-ayuda`}>
          Con código de país si no es de Argentina, por ejemplo +44 7911 123456.
        </p>
        {errorDe("telefono")}
      </div>
      <div className="pn-campo">
        <label htmlFor={`${idf}-email`}>Mail</label>
        <input id={`${idf}-email`} name="email" type="email" inputMode="email" autoComplete="off" value={email} onChange={(e) => setEmail(e.target.value)} {...aria("email")} />
        {errorDe("email")}
      </div>
      {props.modo === "nueva" ? (
        <fieldset className="pn-campo pn-idiomas">
          <legend>Idioma de la reserva</legend>
          <div>
            {IDIOMAS.map((i) => (
              <label key={i} className="pn-opcion">
                <input type="radio" name="idioma" value={i} checked={idioma === i} onChange={() => setIdioma(i)} />
                <span>{IDIOMA_OPCION[i]}</span>
              </label>
            ))}
          </div>
        </fieldset>
      ) : null}
      <div className="pn-campo">
        <label htmlFor={`${idf}-nota`}>
          Nota <span className="pn-opcional">(opcional)</span>
        </label>
        <textarea id={`${idf}-nota`} name="nota" rows={2} value={nota} onChange={(e) => setNota(e.target.value)} lang={idioma} {...aria("nota")} />
        {errorDe("nota")}
      </div>

      {mensaje ? (
        <p className="pn-mensaje" role="alert" tabIndex={-1} ref={mensajeRef}>
          {mensaje.texto}
        </p>
      ) : null}
      <div className="pn-fila-botones">
        <button type="submit" className="pn-boton pn-boton-principal" aria-disabled={enviando || undefined}>
          {enviando ? "Guardando…" : props.modo === "nueva" ? "Guardar reserva" : "Guardar cambios"}
        </button>
        {elegidas.length > 0 || (mensaje?.forzable && props.modo === "editar") ? (
          <button type="button" className="pn-boton pn-boton-claro" aria-disabled={enviando || undefined} onClick={() => void enviar(true)}>
            Forzar{elegidas.length ? ` ${mesasTexto({ mesaId: elegidas.join(",") })}` : ""}
          </button>
        ) : null}
        {props.modo === "editar" ? (
          <button type="button" className="pn-boton pn-boton-claro" onClick={props.onVolver}>
            Volver
          </button>
        ) : null}
      </div>
      {propuesta?.ok && !elegidas.length && hora ? <p className="pn-ayuda">Propuesta para {p} a las {horaCorta(hora)}: la confirma el servidor al guardar.</p> : null}
    </form>
  );
}
