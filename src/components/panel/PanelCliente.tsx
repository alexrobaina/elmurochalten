"use client";
// Lo que comparten todas las pantallas del panel: la banda de error, la cola de toasts (con deshacer), el
// refresco cada 60 s y al volver a la pestaña, el aviso de reserva nueva y el sonido opcional (Web Audio).
// Vive en el layout: no lee la sesión (cada página y cada acción la verifican en el servidor).
import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from "react";
import { accionRefrescar, type RespuestaPanel } from "@/app/(panel)/panel/acciones";
import { BANDA_ERROR, BANDA_SESION, diaRelativo } from "./textos";
import type { Reciente } from "./tipos";

export type Toast = {
  texto: string;
  /** Botón del toast (Deshacer, Cambiar mesa). `nombre` es su nombre accesible completo. */
  accion?: { etiqueta: string; nombre: string; fn: () => void };
  /** Link del toast (WhatsApp). */
  enlace?: { etiqueta: string; href: string };
  /** Los de deshacer van primero en la cola. */
  prioridad?: boolean;
};
type ToastEnCola = Toast & { id: number };
type Banda = { tipo: "error" | "sesion"; texto: string } | null;

type Panel = {
  avisar: (t: Toast) => void;
  mostrarBanda: (b: Banda) => void;
  /** Corre una acción: con sesión vencida o planilla caída muestra la banda; los demás errores los maneja quien llama. */
  ejecutar: <T>(p: Promise<RespuestaPanel<T>>) => Promise<RespuestaPanel<T>>;
  /** Mientras una hoja está abierta, el refresco espera (su contenido no cambia). */
  hojaAbierta: (abierta: boolean) => void;
  sonido: boolean;
  cambiarSonido: (v: boolean) => void;
  registrarRecientes: (items: Reciente[], hoy: string) => void;
};

const Contexto = createContext<Panel | null>(null);

export function usePanel(): Panel {
  const c = useContext(Contexto);
  if (!c) throw new Error("usePanel fuera de PanelCliente");
  return c;
}

const DURACION_TOAST = 6000;
const REFRESCO_MS = 60_000;
const CLAVE_SONIDO = "elmuro-panel-sonido";
const CLAVE_VISTOS = "elmuro-panel-vistos";

const leer = (k: string) => {
  try {
    return localStorage.getItem(k);
  } catch {
    return null;
  }
};
const guardar = (k: string, v: string) => {
  try {
    localStorage.setItem(k, v);
  } catch {}
};

function sonar(ctx: AudioContext | null) {
  if (!ctx) return;
  try {
    // Dos notas cortas y suaves: se oye en la cocina sin parecer una alarma.
    for (const [i, f] of [660, 880].entries()) {
      const o = ctx.createOscillator();
      const g = ctx.createGain();
      o.frequency.value = f;
      const t = ctx.currentTime + i * 0.18;
      g.gain.setValueAtTime(0.0001, t);
      g.gain.exponentialRampToValueAtTime(0.25, t + 0.02);
      g.gain.exponentialRampToValueAtTime(0.0001, t + 0.16);
      o.connect(g).connect(ctx.destination);
      o.start(t);
      o.stop(t + 0.18);
    }
  } catch {}
}

export function PanelCliente({ children }: { children: React.ReactNode }) {
  const [cola, setCola] = useState<ToastEnCola[]>([]);
  const [banda, setBanda] = useState<Banda>(null);
  const [sonido, setSonido] = useState(false);
  const [vuelta, setVuelta] = useState("/panel");
  const sig = useRef(1);
  const abierta = useRef(false);
  const pendiente = useRef(false);
  const audio = useRef<AudioContext | null>(null);
  const vistos = useRef<Set<string> | null>(null);

  useEffect(() => {
    // Preferencia guardada en el dispositivo; se lee después de hidratar.
    // eslint-disable-next-line react-hooks/set-state-in-effect
    setSonido(leer(CLAVE_SONIDO) === "1");
  }, []);

  const avisar = useCallback((t: Toast) => {
    const nuevo = { ...t, id: sig.current++ };
    setCola((c) => (t.prioridad ? [nuevo, ...c.filter((x) => !x.prioridad)] : [...c, nuevo]));
  }, []);

  const mostrarBanda = useCallback((b: Banda) => {
    setVuelta(`${location.pathname}${location.search}`);
    setBanda(b);
  }, []);

  const ejecutar = useCallback(
    async <T,>(p: Promise<RespuestaPanel<T>>): Promise<RespuestaPanel<T>> => {
      try {
        const r = await p;
        if (!r.ok && r.error === "sesion_vencida") mostrarBanda({ tipo: "sesion", texto: BANDA_SESION });
        else if (!r.ok && (r.error === "servicio_no_disponible" || r.error === "ocupado_reintentar")) mostrarBanda({ tipo: "error", texto: BANDA_ERROR });
        else if (r.ok) setBanda(null);
        return r;
      } catch {
        // Sin conexión: nada se marca como hecho.
        mostrarBanda({ tipo: "error", texto: BANDA_ERROR });
        return { ok: false, error: "servicio_no_disponible" };
      }
    },
    [mostrarBanda],
  );

  const refrescar = useCallback(async () => {
    if (abierta.current) {
      pendiente.current = true;
      return;
    }
    pendiente.current = false;
    try {
      const r = await accionRefrescar();
      // Sesión vencida: la página lleva a Entrar y, después, vuelve a esta misma pantalla.
      if (!r.sesion) location.reload();
    } catch {}
  }, []);

  const hojaAbierta = useCallback(
    (v: boolean) => {
      abierta.current = v;
      if (!v && pendiente.current) void refrescar();
    },
    [refrescar],
  );

  useEffect(() => {
    const id = setInterval(() => {
      if (document.visibilityState === "visible") void refrescar();
    }, REFRESCO_MS);
    const alVolver = () => {
      if (document.visibilityState === "visible") void refrescar();
    };
    document.addEventListener("visibilitychange", alVolver);
    return () => {
      clearInterval(id);
      document.removeEventListener("visibilitychange", alVolver);
    };
  }, [refrescar]);

  const cambiarSonido = useCallback((v: boolean) => {
    setSonido(v);
    guardar(CLAVE_SONIDO, v ? "1" : "0");
    if (v) {
      // El navegador solo deja sonar después de un toque: este es el toque.
      try {
        audio.current ??= new AudioContext();
        void audio.current.resume();
        sonar(audio.current);
      } catch {}
    }
  }, []);

  const sonidoRef = useRef(sonido);
  useEffect(() => {
    sonidoRef.current = sonido;
  }, [sonido]);

  const registrarRecientes = useCallback(
    (items: Reciente[], hoy: string) => {
      if (!vistos.current) {
        let previos: string[] | null = null;
        try {
          previos = JSON.parse(sessionStorage.getItem(CLAVE_VISTOS) ?? "null");
        } catch {}
        // La primera vez que se abre el panel en esta pestaña, lo que ya está no es "nuevo".
        vistos.current = new Set(previos ?? items.map((i) => i.id));
      }
      const nuevas = items.filter((i) => !vistos.current!.has(i.id));
      for (const i of items) vistos.current.add(i.id);
      try {
        sessionStorage.setItem(CLAVE_VISTOS, JSON.stringify([...vistos.current].slice(-300)));
      } catch {}
      const deLaWeb = nuevas.filter((i) => i.origen === "web");
      for (const i of deLaWeb) avisar({ texto: `Nueva: ${i.nombre}, ${i.personas} ${i.personas === 1 ? "persona" : "personas"}, ${diaRelativo(i.fecha, hoy)} ${i.hora}` });
      if (deLaWeb.length && sonidoRef.current) {
        try {
          audio.current ??= new AudioContext();
          void audio.current.resume().then(() => sonar(audio.current));
        } catch {}
      }
    },
    [avisar],
  );

  const valor = useMemo<Panel>(
    () => ({ avisar, mostrarBanda, ejecutar, hojaAbierta, sonido, cambiarSonido, registrarRecientes }),
    [avisar, mostrarBanda, ejecutar, hojaAbierta, sonido, cambiarSonido, registrarRecientes],
  );

  const actual = cola[0];
  const cerrarToast = useCallback((id: number) => setCola((c) => c.filter((x) => x.id !== id)), []);

  return (
    <Contexto.Provider value={valor}>
      {banda ? (
        <div className="pn-banda" role="alert">
          <p>{banda.texto}</p>
          {banda.tipo === "sesion" ? (
            <a className="pn-banda-accion" href={`/panel/entrar?vuelta=${encodeURIComponent(vuelta)}`}>
              Entrar de nuevo
            </a>
          ) : (
            <button type="button" className="pn-banda-accion" onClick={() => setBanda(null)}>
              Probá de nuevo
            </button>
          )}
        </div>
      ) : null}
      {children}
      <div className="pn-toasts" role="status" aria-live="polite">
        {actual ? <ToastVista key={actual.id} toast={actual} onFin={() => cerrarToast(actual.id)} /> : null}
      </div>
    </Contexto.Provider>
  );
}

/** Un toast: 6 s, en pausa mientras tiene el foco o el dedo encima. No roba el foco. */
function ToastVista({ toast, onFin }: { toast: ToastEnCola; onFin: () => void }) {
  const [pausa, setPausa] = useState(false);
  const resto = useRef(DURACION_TOAST);
  useEffect(() => {
    if (pausa) return;
    const inicio = Date.now();
    const id = setTimeout(onFin, resto.current);
    return () => {
      clearTimeout(id);
      resto.current = Math.max(1500, resto.current - (Date.now() - inicio));
    };
  }, [pausa, onFin]);
  const pausar = () => setPausa(true);
  const seguir = () => setPausa(false);
  return (
    <div className="pn-toast" onPointerEnter={pausar} onPointerLeave={seguir} onFocus={pausar} onBlur={seguir}>
      <span>{toast.texto}</span>
      {toast.accion ? (
        <button
          type="button"
          aria-label={toast.accion.nombre}
          onClick={() => {
            toast.accion?.fn();
            onFin();
          }}
        >
          {toast.accion.etiqueta}
        </button>
      ) : null}
      {toast.enlace ? (
        <a href={toast.enlace.href} target="_blank" rel="noreferrer">
          {toast.enlace.etiqueta}
          <span className="sr-only"> (se abre en WhatsApp)</span>
        </a>
      ) : null}
    </div>
  );
}

/** Lo que cada página le cuenta al panel: las reservas creadas en las últimas 24 h (para el aviso de nueva). */
export function SincronizarRecientes({ items, hoy }: { items: Reciente[]; hoy: string }) {
  const { registrarRecientes } = usePanel();
  useEffect(() => registrarRecientes(items, hoy), [items, hoy, registrarRecientes]);
  return null;
}
