"use client";
// Widget de reservas (AD-15, EXPERIENCE.md · Widget). Personas → día → horario, con el estado de cada día y de
// cada horario para esas personas. La ventana llega calculada del servidor (consultarVentana de 1 a
// max_personas_reserva): cambiar las personas no hace otro viaje. El navegador solo vuelve a aplicar lo que
// depende del reloj (ajustarVentana). Sin JS: un formulario simple que va a la misma server action.
import { useActionState, useEffect, useRef, useState, useSyncExternalStore, type FormEvent, type ReactNode } from "react";
import { ulid } from "ulid";
import type { ClaveTexto } from "@/content/dictionaries";
import {
  ajustarVentana,
  type ConfigReservas,
  type DiaVentana,
  type EstadoReserva,
  type HoraVentana,
  type ReservaTicket,
  type VentanaPersonas,
  type VentanaPorPersonas,
} from "@/features/reservas/contrato";
import { enfasis } from "@/lib/enfasis";
import { fechaEnChalten, formatearFecha, instante, sumarDias } from "@/lib/fechas";
import type { Idioma } from "@/lib/i18n";

type ClaveWidget = Extract<ClaveTexto, `w.${string}` | `e.${string}` | `t.${string}` | `wa.${string}`>;
export type TextosWidget = Record<ClaveWidget, string>;

type Props = {
  idioma: Idioma;
  locale: string;
  ventana: VentanaPorPersonas;
  config: ConfigReservas;
  /** Número de WhatsApp de Config (solo dígitos); vacío: wa.me deja elegir el chat. */
  whatsapp: string;
  mapa: string;
  direccion: string;
  textos: TextosWidget;
  accion: (previo: EstadoReserva, form: FormData) => Promise<EstadoReserva>;
};

// "Ahora" solo existe en el navegador: en el servidor el widget sale en su versión sin JS.
// Se renueva cuando la pestaña vuelve a estar visible, para no ofrecer horarios que ya pasaron.
let ahoraCliente: number | null = null;
const suscribir = (avisar: () => void) => {
  const alVolver = () => {
    if (document.visibilityState !== "visible") return;
    ahoraCliente = Date.now();
    avisar();
  };
  document.addEventListener("visibilitychange", alVolver);
  return () => document.removeEventListener("visibilitychange", alVolver);
};
const ahoraDelCliente = () => (ahoraCliente ??= Date.now());
const ahoraDelServidor = () => null;

const rellenar = (s: string, vars: Record<string, string | number>) => s.replace(/\{(\w+)\}/g, (m, k: string) => (k in vars ? String(vars[k]) : m));
const linkWa = (numero: string, mensaje: string) => `https://wa.me/${numero.replace(/\D/g, "")}?text=${encodeURIComponent(mensaje)}`;
const reservable = (estado: string) => estado === "libre" || estado === "compartida";

export function WidgetReserva(props: Props) {
  const [intento, setIntento] = useState(0);
  return <Formulario key={intento} {...props} volver={intento > 0} otraReserva={() => setIntento((n) => n + 1)} />;
}

function Formulario({ idioma, locale, ventana, config, whatsapp, mapa, direccion, textos: t, accion, volver, otraReserva }: Props & { volver: boolean; otraReserva: () => void }) {
  const [estado, enviar, enviando] = useActionState(accion, { estado: "inicial" });
  const ahoraMs = useSyncExternalStore(suscribir, ahoraDelCliente, ahoraDelServidor);
  const conJs = ahoraMs !== null;
  const valores = estado.estado === "error" ? estado.valores : undefined;
  const max = config.max_personas_reserva;

  const [personas, setPersonas] = useState(() => Math.min(Math.max(Number(valores?.personas) || 2, 1), max));
  const [fecha, setFecha] = useState<string | null>(valores?.fecha || null);
  const [diaTocado, setDiaTocado] = useState(Boolean(valores?.fecha));
  const [hora, setHora] = useState<string | null>(valores?.hora || null);
  const [aviso, setAviso] = useState("");
  const [errores, setErrores] = useState<Record<string, string>>({});
  const [resumen, setResumen] = useState("");
  const [vuelta, setVuelta] = useState(0);

  const refTitulo = useRef<HTMLHeadingElement>(null);
  const refError = useRef<HTMLDivElement>(null);
  const refCasilla = useRef<HTMLInputElement>(null);
  const refStepper = useRef<HTMLDivElement>(null);
  const refForm = useRef<HTMLFormElement>(null);

  const fmt = (f: string, o: Intl.DateTimeFormatOptions) => formatearFecha(f, locale, o).replace(".", "");
  const largo = (f: string) => fmt(f, { weekday: "long", day: "numeric", month: "long" }).replace(",", "");
  const personasTxt = (n: number) => `${n} ${n === 1 ? t["w.p1"] : t["w.pn"]}`;

  // La ventana del servidor; si la acción volvió con una leída bajo el candado, manda esa.
  const fuente = (estado.estado === "error" && estado.ventana) || ventana;
  const ahora = conJs ? new Date(ahoraMs) : null;
  const vDe = (p: number): VentanaPersonas => {
    const v = fuente[p] ?? { grupoGrande: true, dias: [] };
    return ahora ? ajustarVentana(v, ahora, config) : v;
  };
  const v = vDe(personas);
  const primerLibre = v.dias.find((d) => reservable(d.estado));
  const dia: DiaVentana | undefined = diaTocado ? v.dias.find((d) => d.fecha === fecha && reservable(d.estado)) : primerLibre;
  const horaInfo: HoraVentana | undefined = dia?.horas.find((h) => h.hora === hora && reservable(h.estado));
  const soloCompartida = estado.estado === "error" && estado.error === "solo_compartida";
  const mostrarCompartida = Boolean(horaInfo?.compartida);
  const foto = dia?.foto ?? (estado.estado === "error" ? estado.foto : undefined);

  // Foco después de cada respuesta del servidor (EXPERIENCE.md · State Patterns).
  useEffect(() => {
    if (estado.estado === "confirmada") refTitulo.current?.focus();
    if (estado.estado !== "error") return;
    if (estado.error === "solo_compartida") {
      refCasilla.current?.focus();
      refCasilla.current?.scrollIntoView({ block: "center" });
      return;
    }
    if (estado.error === "datos_invalidos" && estado.campos?.length) {
      const primero = refForm.current?.querySelector<HTMLElement>('[aria-invalid="true"]');
      if (primero) return primero.focus();
    }
    refError.current?.focus();
  }, [estado]);

  // "Hacer otra reserva" lleva el foco al stepper.
  useEffect(() => {
    if (volver) refStepper.current?.querySelector("button")?.focus();
  }, [volver]);

  /** La región se vacía y se vuelve a escribir, para que el lector la anuncie aunque repita el texto. */
  function anunciar(mensaje: string) {
    setAviso("");
    setTimeout(() => setAviso(mensaje), 40);
  }

  function cambiarPersonas(p: number) {
    if (p < 1 || p > max || p === personas) return;
    setAviso("");
    const nueva = vDe(p);
    if (diaTocado && fecha) {
      const sigue = nueva.dias.find((d) => d.fecha === fecha && reservable(d.estado));
      if (!sigue) {
        setFecha(null);
        setHora(null);
        anunciar(rellenar(t["w.deseleccion"], { dia: largo(fecha), personas: personasTxt(p) }));
      }
    }
    setPersonas(p);
  }

  function tocarDia(d: DiaVentana) {
    if (!reservable(d.estado)) {
      const clave = d.estado === "completo" ? "w.avisoDiaCompleto" : "w.avisoDiaCerrado";
      return anunciar(rellenar(t[clave], { dia: largo(d.fecha), personas: personasTxt(personas) }));
    }
    setDiaTocado(true);
    setFecha(d.fecha);
    setAviso("");
  }

  function tocarHora(h: HoraVentana) {
    if (!reservable(h.estado)) {
      const clave = h.estado === "bloqueada" ? "w.avisoHoraCerrada" : h.estado === "pasada" ? "w.avisoDirecto" : "w.avisoCompleto";
      return anunciar(rellenar(t[clave], { hora: h.hora, personas: personasTxt(personas) }));
    }
    if (!diaTocado && dia) {
      setDiaTocado(true);
      setFecha(dia.fecha);
    }
    setHora(h.hora);
    setAviso("");
    setErrores((e) => ({ ...e, hora: "", acepta_compartida: "" }));
  }

  // Errores del servidor por campo (datos_invalidos), con los textos del widget.
  const erroresServidor: Record<string, string> = {};
  if (estado.estado === "error" && estado.error === "datos_invalidos") {
    for (const c of estado.campos ?? []) {
      if (c === "nombre") erroresServidor.nombre = t["w.errName"];
      else if (c === "email") erroresServidor.email = t["w.errEmail"];
      else if (c === "telefono") erroresServidor.telefono = idioma !== "es" && !valores?.telefono?.trim().startsWith("+") ? t["w.errTelPlus"] : t["w.errPhone"];
      else if (c === "fecha" || c === "hora" || c === "personas") erroresServidor.hora = t["w.errSlot"];
    }
  }
  const error = (campo: string) => errores[campo] ?? erroresServidor[campo] ?? "";

  const etiquetas: Record<string, string> = {
    hora: t["w.horario"].toLocaleLowerCase(locale),
    acepta_compartida: t["w.compartida"],
    nombre: t["w.nombre"].toLocaleLowerCase(locale),
    telefono: t["w.tel"],
    email: t["w.email"].toLocaleLowerCase(locale),
  };
  const armarResumen = (campos: string[]) =>
    campos.length > 1
      ? rellenar(t["w.errResumen"], { n: campos.length, campos: new Intl.ListFormat(locale, { type: "conjunction" }).format(campos.map((c) => etiquetas[c])) })
      : "";

  function alEnviar(e: FormEvent<HTMLFormElement>) {
    if (!conJs) return;
    const f = e.currentTarget;
    const campo = (n: string) => f.elements.namedItem(n) as HTMLInputElement | null;
    const nuevos: Record<string, string> = {};
    if (!dia || !horaInfo) nuevos.hora = t["w.errSlot"];
    else if (horaInfo.compartida && !refCasilla.current?.checked) nuevos.acepta_compartida = rellenar(t["w.errCompartida"], { hora: horaInfo.hora });
    if (!campo("nombre")?.value.trim()) nuevos.nombre = t["w.errName"];
    const tel = campo("telefono")?.value.trim() ?? "";
    if (!tel || tel.replace(/\D/g, "").length < 6) nuevos.telefono = t["w.errPhone"];
    else if (idioma !== "es" && !tel.startsWith("+")) nuevos.telefono = t["w.errTelPlus"];
    if (!campo("email")?.value.trim() || !campo("email")?.checkValidity()) nuevos.email = t["w.errEmail"];
    const campos = Object.keys(nuevos);
    setErrores(nuevos);
    if (campos.length) {
      e.preventDefault();
      setResumen(armarResumen(campos));
      setVuelta((n) => n + 1);
      // El foco va al primer campo con error (el horario no es un campo: se anuncia en el resumen).
      requestAnimationFrame(() => {
        const primero = f.querySelector<HTMLElement>('[aria-invalid="true"]');
        if (primero) primero.focus();
        else refError.current?.focus();
      });
      return;
    }
    setResumen("");
    const clave = campo("clave");
    if (clave && !clave.value) clave.value = ulid();
  }

  // ── Confirmada: el ticket reemplaza al formulario.
  if (estado.estado === "confirmada") {
    return <Ticket reserva={estado.reserva} t={t} locale={locale} whatsapp={whatsapp} mapa={mapa} direccion={direccion} refTitulo={refTitulo} otraReserva={conJs ? otraReserva : undefined} />;
  }

  // ── Sin servicio: "Ya casi: mandanos la reserva por WhatsApp".
  if (estado.estado === "error" && estado.error === "servicio_no_disponible" && estado.reserva) {
    const r = estado.reserva;
    return (
      <div className="ticket ticket-wa">
        <Check />
        <h3 tabIndex={-1} ref={refTitulo}>
          {t["t.title"]}
        </h3>
        <dl className="tbody">
          <dt>{t["t.dia"]}</dt>
          <dd>{largo(r.fecha)}</dd>
          <dt>{t["t.hora"]}</dt>
          <dd>{r.hora}</dd>
          <dt>{t["t.mesa"]}</dt>
          <dd>{personasTxt(r.personas)}</dd>
          <dt>{t["t.nombre"]}</dt>
          <dd>{r.nombre}</dd>
        </dl>
        <p>{t["t.text"]}</p>
        <a className="btn btn-wa" href={estado.whatsapp} target="_blank" rel="noopener">
          {t["t.wa"]}
          <span className="sr-only"> {t["w.abreWa"]}</span>
        </a>
        <button type="button" className="btn again" onClick={otraReserva}>
          {t["t.again"]}
        </button>
      </div>
    );
  }

  // Mensaje general (servidor o resumen de validación) y salida por WhatsApp.
  let mensaje = resumen;
  let waError: string | undefined;
  if (!mensaje && estado.estado === "error") {
    const e = estado.error;
    const n = Number(valores?.personas) || personas;
    waError = estado.whatsapp;
    if (e === "datos_invalidos") mensaje = estado.campos?.length ? armarResumen(estado.campos.filter((c) => c in etiquetas)) : t["e.datos_invalidos"];
    else if (e === "sin_cupo") mensaje = rellenar(t["e.sin_cupo"], { n: personasTxt(n) });
    else if (e === "grupo_grande" && n <= max) mensaje = rellenar(t["w.sinMesa"], { personas: personasTxt(n) });
    else if (e !== "solo_compartida") mensaje = t[`e.${e}`];
  }
  const errorCasilla = error("acepta_compartida") || (soloCompartida && hora === valores?.hora ? rellenar(t["e.solo_compartida"], { hora: valores?.hora ?? "" }) : "");

  const waSimple = linkWa(whatsapp, t["wa.simple"]);
  const waGrupo = linkWa(whatsapp, rellenar(t["wa.grupo"], { max }));
  const wa = (href: string, texto: string) => (
    <a className="w-wa" href={href} target="_blank" rel="noopener">
      {texto}
      <span className="sr-only"> {t["w.abreWa"]}</span>
    </a>
  );

  const casilla = (
    <div className="w-comp">
      {/* eslint-disable-next-line @next/next/no-img-element -- la foto ya está optimizada (scripts/optimize-images.mjs) */}
      {foto ? <img className="w-comp-foto" src={foto} alt={t["w.compartidaAlt"]} width={800} height={600} loading="lazy" decoding="async" /> : null}
      <p id="r-comp-txt">{enfasisPrimeraParte(t["w.compartidaTexto"])}</p>
      <label className="w-check" htmlFor="r-compartida">
        <input
          ref={refCasilla}
          key={`${dia?.fecha}-${hora}`}
          type="checkbox"
          id="r-compartida"
          name="acepta_compartida"
          value="1"
          required
          defaultChecked={false}
          aria-invalid={errorCasilla ? true : undefined}
          aria-describedby={errorCasilla ? "r-comp-txt r-comp-err" : "r-comp-txt"}
          autoFocus={!conJs && soloCompartida ? true : undefined}
          onChange={() => setErrores((e) => ({ ...e, acepta_compartida: "" }))}
        />
        <span>{t["w.compartidaAcepto"]}</span>
      </label>
      {errorCasilla && (
        <p className="w-field-err" id="r-comp-err">
          {errorCasilla}
        </p>
      )}
    </div>
  );

  // ── Pasos con JS.
  const todosCerrados = v.dias.every((d) => d.estado === "cerrado" || d.estado === "no_abre");
  const todosCompletos = !todosCerrados && !primerLibre;
  const sinOpciones = v.grupoGrande || todosCerrados || todosCompletos;

  let pasos: ReactNode;
  if (conJs) {
    pasos = (
      <>
        <input type="hidden" name="fecha" value={dia?.fecha ?? ""} />
        <input type="hidden" name="personas" value={personas} />
        <input type="hidden" name="hora" value={horaInfo?.hora ?? ""} />
        <div className="w-step">
          <div className="w-label">
            <span id="l-personas">{t["w.personas"]}</span>
          </div>
          <div className="stepper" role="group" aria-labelledby="l-personas" ref={refStepper}>
            <button type="button" aria-label={t["w.menos"]} aria-disabled={personas <= 1 || undefined} onClick={() => cambiarPersonas(personas - 1)}>
              −
            </button>
            <output aria-live="polite">
              {personas}
              <span className="sr-only"> {personas === 1 ? t["w.p1"] : t["w.pn"]}</span>
            </output>
            <button type="button" aria-label={t["w.mas"]} aria-disabled={personas >= max || undefined} onClick={() => cambiarPersonas(personas + 1)}>
              +
            </button>
          </div>
          {personas >= max && wa(waGrupo, rellenar(t["w.grupo"], { max }))}
        </div>

        <div className="w-step">
          <div className="w-label">
            <span id="l-dia">{t["w.dia"]}</span>
            <output>{dia ? largo(dia.fecha) : ""}</output>
          </div>
          {v.grupoGrande ? (
            <div className="w-vacio">
              <p>{rellenar(t["w.sinMesa"], { personas: personasTxt(personas) })}</p>
              {wa(waSimple, t["t.whatsapp"])}
            </div>
          ) : todosCerrados ? (
            <div className="w-vacio">
              <p>{t["w.todoCerrado"]}</p>
              {wa(waSimple, t["t.whatsapp"])}
            </div>
          ) : (
            <>
              <div className="dates" role="group" aria-labelledby="l-dia">
                {v.dias.map((d) => (
                  <button
                    key={d.fecha}
                    type="button"
                    className={d.estado === "compartida" ? "date comp" : "date"}
                    aria-pressed={dia?.fecha === d.fecha}
                    aria-disabled={!reservable(d.estado) || undefined}
                    onClick={() => tocarDia(d)}
                  >
                    <small>{fmt(d.fecha, { weekday: "short" })}</small>
                    <b>{Number(d.fecha.slice(8))}</b>
                    <span>{palabraDia(d.estado, t)}</span>
                  </button>
                ))}
              </div>
              {todosCompletos && (
                <div className="w-vacio">
                  <p>{rellenar(t["w.todoCompleto"], { n: personasTxt(personas) })}</p>
                  {wa(waSimple, t["t.whatsapp"])}
                </div>
              )}
            </>
          )}
        </div>

        {!sinOpciones && (
          <div className="w-step">
            <div className="w-label">
              <span id="l-hora">{t["w.horario"]}</span>
              <output>{horaInfo?.hora ?? t["w.pick"]}</output>
            </div>
            <div className="slots" role="group" aria-labelledby="l-hora" aria-describedby={error("hora") ? "r-hora-err" : undefined}>
              {(dia?.horas ?? []).map((h) => (
                <button
                  key={h.hora}
                  type="button"
                  className={h.estado === "compartida" ? "slot comp" : "slot"}
                  aria-pressed={horaInfo?.hora === h.hora}
                  aria-disabled={!reservable(h.estado) || undefined}
                  onClick={() => tocarHora(h)}
                >
                  {h.hora}
                  <small>
                    <span className="sr-only">, </span>
                    {palabraHora(h.estado, t)}
                  </small>
                </button>
              ))}
            </div>
            {error("hora") && (
              <p className="w-field-err" id="r-hora-err">
                {error("hora")}
              </p>
            )}
            {mostrarCompartida && casilla}
          </div>
        )}
        <p className="w-aviso" role="status">
          {aviso}
        </p>
      </>
    );
  } else {
    // ── Sin JS: personas, fecha y hora en select. La server action valida todo.
    const todas = Object.values(fuente).flatMap((x) => x.dias);
    const fechas = [...new Set(todas.filter((d) => d.estado !== "cerrado" && d.estado !== "no_abre").map((d) => d.fecha))].sort();
    const horas = [...new Set(todas.flatMap((d) => d.horas.map((h) => h.hora)))].sort();
    pasos = (
      <div className="w-step">
        <div className="w-nojs">
          <div className="field">
            <label htmlFor="r-personas">{t["w.personas"]}</label>
            <select id="r-personas" name="personas" defaultValue={valores?.personas || "2"}>
              {Array.from({ length: max }, (_, i) => i + 1).map((p) => (
                <option key={p} value={p}>
                  {personasTxt(p)}
                </option>
              ))}
            </select>
          </div>
          <div className="field">
            <label htmlFor="r-fecha">{t["w.dia"]}</label>
            <select id="r-fecha" name="fecha" required defaultValue={valores?.fecha} aria-invalid={error("hora") ? true : undefined}>
              {fechas.map((f) => (
                <option key={f} value={f}>
                  {largo(f)}
                </option>
              ))}
            </select>
          </div>
          <div className="field">
            <label htmlFor="r-hora">{t["w.horario"]}</label>
            <select id="r-hora" name="hora" required defaultValue={valores?.hora} aria-invalid={error("hora") ? true : undefined}>
              {horas.map((h) => (
                <option key={h}>{h}</option>
              ))}
            </select>
          </div>
        </div>
        {/* La casilla es obligatoria: sin JS solo aparece cuando el servidor dijo que solo queda compartida. */}
        {soloCompartida && casilla}
        {wa(waGrupo, rellenar(t["w.grupo"], { max }))}
      </div>
    );
  }

  const campo = (id: string, nombre: string, etiqueta: string, input: (props: Record<string, unknown>) => ReactNode, ayuda?: string) => {
    const err = error(nombre);
    const describe = [ayuda ? `${id}-ayuda` : "", err ? `${id}-err` : ""].filter(Boolean).join(" ") || undefined;
    const primerError = !conJs && !soloCompartida && Object.keys(erroresServidor)[0] === nombre;
    return (
      <div className={nombre === "email" ? "field full" : "field"}>
        <label htmlFor={id}>{etiqueta}</label>
        {input({ id, name: nombre, "aria-invalid": err ? true : undefined, "aria-describedby": describe, autoFocus: primerError || undefined })}
        {ayuda && (
          <small className="w-ayuda" id={`${id}-ayuda`}>
            {ayuda}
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
    <form ref={refForm} action={enviar} onSubmit={alEnviar} noValidate={conJs}>
      {!conJs && estado.estado === "error" && <title>{`${t["w.tituloError"]} · El Muro`}</title>}
      {!conJs && mensaje && (
        <p className="w-error w-error-top" role="alert">
          {mensaje}
        </p>
      )}
      <input type="hidden" name="idioma" value={idioma} />
      <input type="hidden" name="clave" defaultValue="" />
      <div className="hp" aria-hidden="true">
        <label>
          {t["w.honeypot"]}
          <input name="sitio_web" tabIndex={-1} autoComplete="off" />
        </label>
      </div>

      {pasos}

      {!(conJs && sinOpciones) && (
        <>
          <div className="fields">
            {campo("r-nombre", "nombre", t["w.nombre"], (p) => <input {...p} autoComplete="name" required maxLength={80} defaultValue={valores?.nombre} />)}
            {campo(
              "r-tel",
              "telefono",
              t["w.tel"],
              (p) => <input {...p} type="tel" inputMode="tel" autoComplete="tel" required maxLength={30} placeholder={t["w.telPh"]} defaultValue={valores?.telefono} />,
              t["w.telAyuda"],
            )}
            {campo("r-email", "email", t["w.email"], (p) => <input {...p} type="email" autoComplete="email" required maxLength={120} defaultValue={valores?.email} />)}
            <div className="field full">
              <label htmlFor="r-nota">{t["w.nota"]}</label>
              <textarea id="r-nota" name="nota" rows={2} maxLength={500} defaultValue={valores?.nota} />
            </div>
          </div>
          <div className="w-error" ref={refError} tabIndex={-1} role={conJs ? "alert" : undefined}>
            {conJs && mensaje && <p key={vuelta}>{mensaje}</p>}
            {waError && wa(waError, t["t.whatsapp"])}
          </div>
          <button type="submit" className="btn w-submit" data-cursor="OK" disabled={enviando}>
            <span>{enviando ? t["w.enviando"] : t["w.confirmar"]}</span>
          </button>
          <p className="w-priv">{t["w.privacidad"]}</p>
        </>
      )}
    </form>
  );
}

/** "Mesa compartida: una mesa larga…" → la primera parte en negrita, como en el mockup. */
function enfasisPrimeraParte(texto: string): ReactNode {
  const i = texto.indexOf(":");
  if (i < 0) return texto;
  return (
    <>
      <strong>{texto.slice(0, i + 1)}</strong>
      {texto.slice(i + 1)}
    </>
  );
}

function palabraDia(estado: DiaVentana["estado"], t: TextosWidget) {
  if (estado === "libre") return t["w.free"];
  if (estado === "compartida") return t["w.compartidaCorta"];
  if (estado === "completo") return t["w.completo"];
  return t["w.cerrado"];
}

function palabraHora(estado: HoraVentana["estado"], t: TextosWidget) {
  if (estado === "libre") return t["w.free"];
  if (estado === "compartida") return t["w.compartida"];
  if (estado === "completo") return t["w.completo"];
  if (estado === "bloqueada") return t["w.cerrado"];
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

const icsTexto = (s: string) => s.replace(/[\\;,]/g, (c) => `\\${c}`).replace(/\n/g, "\\n");
const icsFecha = (d: Date) => d.toISOString().replace(/[-:]/g, "").replace(/\.\d{3}/, "");

/** .ics armado en el navegador: "El Muro · mesa para {n}", 2 h, con la dirección (EXPERIENCE.md). */
function descargarIcs(r: ReservaTicket, titulo: string, direccion: string) {
  const inicio = instante(r.fecha, r.hora);
  const fin = new Date(inicio.getTime() + 2 * 60 * 60 * 1000);
  const ics = [
    "BEGIN:VCALENDAR",
    "VERSION:2.0",
    "PRODID:-//El Muro//Reservas//ES",
    "BEGIN:VEVENT",
    `UID:${r.id}@el-muro`,
    `DTSTAMP:${icsFecha(new Date())}`,
    `DTSTART:${icsFecha(inicio)}`,
    `DTEND:${icsFecha(fin)}`,
    `SUMMARY:${icsTexto(titulo)}`,
    `LOCATION:${icsTexto(direccion)}`,
    `URL:${r.linkCancelacion}`,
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
  reserva: ReservaTicket;
  t: TextosWidget;
  locale: string;
  whatsapp: string;
  mapa: string;
  direccion: string;
  refTitulo: React.RefObject<HTMLHeadingElement | null>;
  /** Sin JS no hay calendario ni "otra reserva" (se recarga la página). */
  otraReserva?: () => void;
};

/** El ticket dice lo mismo que el mail de confirmación (AD-6). Nunca el número de mesa. */
function Ticket({ reserva: r, t, locale, whatsapp, mapa, direccion, refTitulo, otraReserva }: PropsTicket) {
  const largo = formatearFecha(r.fecha, locale, { weekday: "long", day: "numeric", month: "long" }).replace(",", "");
  const hoy = fechaEnChalten(new Date());
  const titulo = r.fecha === hoy ? t["t.okHoy"] : r.fecha === sumarDias(hoy, 1) ? t["t.okManana"] : rellenar(t["t.okDia"], { dia: largo });
  const personas = `${r.personas} ${r.personas === 1 ? t["w.p1"] : t["w.pn"]}`;
  const wa = linkWa(whatsapp, rellenar(t["wa.tengo"], { dia: largo, hora: r.hora, nombre: r.nombre }));
  return (
    <div className="ticket ticket-ok">
      <Check />
      <h3 tabIndex={-1} ref={refTitulo}>
        {enfasis(titulo)}
      </h3>
      <dl className="t-datos">
        <dt>{t["t.dia"]}</dt>
        <dd>{largo}</dd>
        <dt>{t["t.hora"]}</dt>
        <dd>{r.hora}</dd>
        <dt>{t["t.mesa"]}</dt>
        <dd>{r.compartida ? `${personas} · ${t["w.compartida"]}` : personas}</dd>
        <dt>{t["t.nombre"]}</dt>
        <dd>{r.nombre}</dd>
      </dl>
      <p className="t-tol">{t["t.tolerancia"]}</p>
      {r.compartida && (
        <div className="t-comp">
          {/* eslint-disable-next-line @next/next/no-img-element -- la foto ya está optimizada (scripts/optimize-images.mjs) */}
          {r.foto ? <img src={r.foto} alt="" width={84} height={63} /> : null}
          <span>{t["t.compartida"]}</span>
        </div>
      )}
      <div className="t-acc">
        {otraReserva && (
          <button type="button" onClick={() => descargarIcs(r, rellenar(t["t.ics"], { n: r.personas }), direccion)}>
            {t["t.calendario"]}
          </button>
        )}
        <a href={mapa} target="_blank" rel="noopener">
          {t["t.llegar"]}
          <span className="sr-only"> {t["w.abreMapa"]}</span>
        </a>
        <a href={wa} target="_blank" rel="noopener">
          {t["t.whatsapp"]}
          <span className="sr-only"> {t["w.abreWa"]}</span>
        </a>
      </div>
      <p className="t-mail">{rellenar(t["t.mail"], { mail: r.email })}</p>
      <div className="t-pie">
        <a className="t-cancel" href={r.linkCancelacion}>
          {t["t.cancelar"]}
        </a>
        {otraReserva && (
          <button type="button" className="t-otra" onClick={otraReserva}>
            {t["t.again"]}
          </button>
        )}
      </div>
    </div>
  );
}
