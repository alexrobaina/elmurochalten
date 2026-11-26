"use client";
// Widget de reservas (AD-15). Sin JS: un formulario simple (fecha, hora, personas) que va a la server action.
// Con JS: días, personas y horarios como en el boceto, armados con consultarDisponibilidad.
import { useActionState, useState, useSyncExternalStore, type FormEvent } from "react";
import { ulid } from "ulid";
import {
  consultarDisponibilidad,
  ventanaReserva,
  type ConfigReservas,
  type EstadoReserva,
  type Horario,
} from "@/features/reservas/contrato";
import { formatearFecha, rangoFechas } from "@/lib/fechas";
import type { Idioma } from "@/lib/i18n";

export type TextosWidget = Record<
  | "w.dia" | "w.personas" | "w.horario" | "w.nombre" | "w.tel" | "w.email" | "w.nota" | "w.confirmar" | "w.enviando"
  | "w.free" | "w.pick" | "w.sinHorarios" | "w.menos" | "w.mas" | "w.grupo" | "w.p1" | "w.pn" | "w.honeypot" | "w.privacidad"
  | "w.errSlot" | "w.errName" | "w.errPhone" | "w.errEmail"
  | "e.sin_cupo" | "e.fuera_de_ventana" | "e.grupo_grande" | "e.datos_invalidos" | "e.ocupado_reintentar" | "e.servicio_no_disponible"
  | "t.title" | "t.text" | "t.wa" | "t.again" | "t.dia" | "t.hora" | "t.mesa" | "t.nombre",
  string
>;

type Props = {
  idioma: Idioma;
  locale: string;
  horarios: Horario[];
  config: ConfigReservas;
  linkGrupo: string;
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

export function WidgetReserva(props: Props) {
  const [intento, setIntento] = useState(0);
  return <Formulario key={intento} {...props} otraReserva={() => setIntento((n) => n + 1)} />;
}

function Formulario({ idioma, locale, horarios, config, linkGrupo, textos: t, accion, otraReserva }: Props & { otraReserva: () => void }) {
  const [estado, enviar, enviando] = useActionState(accion, { estado: "inicial" });
  const ahoraMs = useSyncExternalStore(suscribir, ahoraDelCliente, ahoraDelServidor);
  const ahora = ahoraMs === null ? null : new Date(ahoraMs);
  const valores = estado.estado === "error" ? estado.valores : undefined;

  const ventana = ahora ? ventanaReserva(ahora, config) : null;
  const dias = ventana ? rangoFechas(ventana.desde, ventana.hasta) : [];
  const [fecha, setFecha] = useState<string | null>(valores?.fecha || null);
  const [personas, setPersonas] = useState(Math.min(Number(valores?.personas) || 2, config.max_personas_reserva));
  const [hora, setHora] = useState<string | null>(valores?.hora || null);
  const [aviso, setAviso] = useState("");

  const dia = fecha && dias.includes(fecha) ? fecha : (dias[0] ?? null);
  const disp = ahora && dia ? consultarDisponibilidad(dia, personas, { horarios, config, ahora }) : null;
  const libres = disp?.ok ? disp.data : [];
  const horaElegida = hora && libres.includes(hora) ? hora : null;
  const fmt = (f: string, o: Intl.DateTimeFormatOptions) => formatearFecha(f, locale, o).replace(".", "");
  const largo: Intl.DateTimeFormatOptions = { weekday: "long", day: "numeric", month: "long" };

  if (estado.estado === "error" && estado.error === "servicio_no_disponible" && estado.reserva) {
    const r = estado.reserva;
    return (
      <div className="ticket" role="status">
        <svg className="ok" viewBox="0 0 84 84" fill="none" aria-hidden="true">
          <circle cx="42" cy="42" r="38" stroke="#8C4A1A" strokeWidth="3" />
          <path d="M26 43 L37 54 L58 32" stroke="#8C4A1A" strokeWidth="4" strokeLinecap="round" strokeLinejoin="round" />
        </svg>
        <h3>{t["t.title"]}</h3>
        <dl className="tbody">
          <dt>{t["t.dia"]}</dt>
          <dd>{fmt(r.fecha, largo)}</dd>
          <dt>{t["t.hora"]}</dt>
          <dd>{r.hora}</dd>
          <dt>{t["t.mesa"]}</dt>
          <dd>
            {r.personas} {r.personas === 1 ? t["w.p1"] : t["w.pn"]}
          </dd>
          <dt>{t["t.nombre"]}</dt>
          <dd>{r.nombre}</dd>
        </dl>
        <p>{t["t.text"]}</p>
        <a className="btn btn-wa" href={estado.whatsapp} target="_blank" rel="noopener">
          {t["t.wa"]} <span className="arr" aria-hidden="true">→</span>
        </a>
        <button type="button" className="btn again" onClick={otraReserva}>
          {t["t.again"]}
        </button>
      </div>
    );
  }

  // Campos que el servidor rechazó (datos_invalidos): se marcan y se muestra el mensaje del primero.
  const campos = estado.estado === "error" ? (estado.campos ?? []) : [];
  const invalido = (campo: string) => (campos.includes(campo) ? true : undefined);
  const MENSAJES: Record<string, keyof TextosWidget> = { hora: "w.errSlot", nombre: "w.errName", telefono: "w.errPhone", email: "w.errEmail" };
  const porCampo = campos.map((c) => MENSAJES[c]).find(Boolean);
  const error = estado.estado === "error" ? t[porCampo ?? `e.${estado.error}`] : "";

  function alEnviar(e: FormEvent<HTMLFormElement>) {
    const f = e.currentTarget;
    const campo = (n: string) => f.elements.namedItem(n) as HTMLInputElement | null;
    let falta = "";
    if (ahora && !horaElegida) falta = t["w.errSlot"];
    else if (!campo("nombre")?.value.trim()) falta = t["w.errName"];
    else if (!campo("telefono")?.value.trim()) falta = t["w.errPhone"];
    else if (!campo("email")?.checkValidity()) falta = t["w.errEmail"];
    if (falta) {
      e.preventDefault();
      setAviso(falta);
      return;
    }
    setAviso("");
    const clave = campo("clave");
    if (clave && !clave.value) clave.value = ulid();
  }

  const horasPosibles = [...new Set(horarios.filter((h) => h.activo).map((h) => h.hora))].sort();

  return (
    <form action={enviar} onSubmit={alEnviar} noValidate={ahora !== null}>
      <input type="hidden" name="idioma" value={idioma} />
      <input type="hidden" name="clave" defaultValue="" />
      <div className="hp" aria-hidden="true">
        <label>
          {t["w.honeypot"]}
          <input name="sitio_web" tabIndex={-1} autoComplete="off" />
        </label>
      </div>

      {ahora === null ? (
        <div className="w-step">
          <div className="w-nojs">
            <div className="field">
              <label htmlFor="r-fecha">{t["w.dia"]}</label>
              <input id="r-fecha" name="fecha" type="date" required defaultValue={valores?.fecha} aria-invalid={invalido("fecha")} />
            </div>
            <div className="field">
              <label htmlFor="r-hora">{t["w.horario"]}</label>
              <select id="r-hora" name="hora" required defaultValue={valores?.hora} aria-invalid={invalido("hora")}>
                {horasPosibles.map((h) => (
                  <option key={h}>{h}</option>
                ))}
              </select>
            </div>
            <div className="field">
              <label htmlFor="r-personas">{t["w.personas"]}</label>
              <input
                id="r-personas"
                name="personas"
                type="number"
                min={1}
                max={config.max_personas_reserva}
                required
                defaultValue={valores?.personas || 2}
                aria-invalid={invalido("personas")}
              />
            </div>
          </div>
          <a className="w-grupo" href={linkGrupo} target="_blank" rel="noopener">
            {t["w.grupo"]}
          </a>
        </div>
      ) : (
        <>
          <input type="hidden" name="fecha" value={dia ?? ""} />
          <input type="hidden" name="personas" value={personas} />
          <input type="hidden" name="hora" value={horaElegida ?? ""} />
          <div className="w-step">
            <div className="w-label">
              <span>{t["w.dia"]}</span>
              <output>{dia ? fmt(dia, largo) : ""}</output>
            </div>
            <div className="dates" role="group" aria-label={t["w.dia"]}>
              {dias.map((f) => (
                <button
                  key={f}
                  type="button"
                  className="date"
                  aria-pressed={f === dia}
                  aria-label={fmt(f, largo)}
                  onClick={() => setFecha(f)}
                >
                  <small>{fmt(f, { weekday: "short" })}</small>
                  <b>{Number(f.slice(8))}</b>
                  <span>{fmt(f, { month: "short" })}</span>
                </button>
              ))}
            </div>
          </div>
          <div className="w-step">
            <div className="w-label">
              <span>{t["w.personas"]}</span>
            </div>
            <div className="stepper">
              <button type="button" aria-label={t["w.menos"]} disabled={personas <= 1} onClick={() => setPersonas((p) => Math.max(1, p - 1))}>
                −
              </button>
              <output aria-live="polite">{personas}</output>
              <button
                type="button"
                aria-label={t["w.mas"]}
                disabled={personas >= config.max_personas_reserva}
                onClick={() => setPersonas((p) => Math.min(config.max_personas_reserva, p + 1))}
              >
                +
              </button>
              <div className="dots" aria-hidden="true">
                {Array.from({ length: personas }, (_, i) => (
                  <i key={i} />
                ))}
              </div>
            </div>
            <a className="w-grupo" href={linkGrupo} target="_blank" rel="noopener">
              {t["w.grupo"]}
            </a>
          </div>
          <div className="w-step">
            <div className="w-label">
              <span>{t["w.horario"]}</span>
              <output>{horaElegida ?? t["w.pick"]}</output>
            </div>
            <div className="slots" role="group" aria-label={t["w.horario"]}>
              {libres.map((h) => (
                <button
                  key={h}
                  type="button"
                  className="slot"
                  aria-pressed={h === horaElegida}
                  onClick={() => {
                    setHora(h);
                    setAviso("");
                  }}
                >
                  {h}
                  <small>{t["w.free"]}</small>
                </button>
              ))}
              {libres.length === 0 && <p className="w-empty">{disp && !disp.ok ? t[`e.${disp.error}`] : t["w.sinHorarios"]}</p>}
            </div>
          </div>
        </>
      )}

      <div className="fields">
        <div className="field">
          <label htmlFor="r-nombre">{t["w.nombre"]}</label>
          <input id="r-nombre" name="nombre" autoComplete="name" required maxLength={80} defaultValue={valores?.nombre} aria-invalid={invalido("nombre")} />
        </div>
        <div className="field">
          <label htmlFor="r-tel">{t["w.tel"]}</label>
          <input id="r-tel" name="telefono" type="tel" autoComplete="tel" required maxLength={30} defaultValue={valores?.telefono} aria-invalid={invalido("telefono")} />
        </div>
        <div className="field full">
          <label htmlFor="r-email">{t["w.email"]}</label>
          <input id="r-email" name="email" type="email" autoComplete="email" required maxLength={120} defaultValue={valores?.email} aria-invalid={invalido("email")} />
        </div>
        <div className="field full">
          <label htmlFor="r-nota">{t["w.nota"]}</label>
          <textarea id="r-nota" name="nota" rows={2} maxLength={500} defaultValue={valores?.nota} />
        </div>
      </div>
      <p className="w-error" role="alert">
        {aviso || error}
        {!aviso && estado.estado === "error" && estado.whatsapp && (
          <>
            {" "}
            <a href={estado.whatsapp} target="_blank" rel="noopener">
              WhatsApp ↗
            </a>
          </>
        )}
      </p>
      <button type="submit" className="btn w-submit" data-cursor="OK" disabled={enviando}>
        <span>{enviando ? t["w.enviando"] : t["w.confirmar"]}</span> <span className="arr" aria-hidden="true">→</span>
      </button>
      <p className="w-priv">{t["w.privacidad"]}</p>
    </form>
  );
}
