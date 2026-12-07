"use client";
// Lo que comparten todas las pantallas del panel: la banda de error, la cola de toasts (con deshacer), el
// refresco cada 60 s y al volver a la pestaña, el aviso de reserva nueva y el sonido opcional (Web Audio).
// Vive en el layout: no lee la sesión (cada página y cada acción la verifican en el servidor).
import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from "react";
import { refreshAction, type PanelResponse } from "@/app/(panel)/panel/actions";
import { ERROR_BANNER, SESSION_BANNER, relativeDay } from "./texts";
import type { RecentBooking } from "./types";

export type Toast = {
  text: string;
  /** Botón del toast (Deshacer, Cambiar mesa). `nombre` es su nombre accesible completo. */
  action?: { label: string; name: string; fn: () => void };
  /** Link del toast (WhatsApp). */
  link?: { label: string; href: string };
  /** Los de deshacer van primero en la cola. */
  priority?: boolean;
};
type QueuedToast = Toast & { id: number };
type Banner = { type: "error" | "sesion"; text: string } | null;

type Panel = {
  notify: (t: Toast) => void;
  showBanner: (b: Banner) => void;
  /** Corre una acción: con sesión vencida o planilla caída muestra la banda; los demás errores los maneja quien llama. */
  execute: <T>(p: Promise<PanelResponse<T>>) => Promise<PanelResponse<T>>;
  /** Mientras una hoja está abierta, el refresco espera (su contenido no cambia). */
  openSheet: (isOpen: boolean) => void;
  sound: boolean;
  changeSound: (v: boolean) => void;
  recordRecent: (items: RecentBooking[], today: string) => void;
};

const Context = createContext<Panel | null>(null);

export function usePanel(): Panel {
  const c = useContext(Context);
  if (!c) throw new Error("usePanel fuera de PanelCliente");
  return c;
}

const TOAST_DURATION = 6000;
const REFRESH_MS = 60_000;
const SOUND_KEY = "elmuro-panel-sonido";
const SEEN_KEY = "elmuro-panel-vistos";

const read = (k: string) => {
  try {
    return localStorage.getItem(k);
  } catch {
    return null;
  }
};
const save = (k: string, v: string) => {
  try {
    localStorage.setItem(k, v);
  } catch {}
};

function playSound(ctx: AudioContext | null) {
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

export function PanelClient({ children }: { children: React.ReactNode }) {
  const [queue, setQueue] = useState<QueuedToast[]>([]);
  const [banner, setBanner] = useState<Banner>(null);
  const [sound, setSound] = useState(false);
  const [returnTo, setReturnTo] = useState("/panel");
  const nextId = useRef(1);
  const isOpen = useRef(false);
  const pending = useRef(false);
  const audio = useRef<AudioContext | null>(null);
  const seen = useRef<Set<string> | null>(null);

  useEffect(() => {
    // Preferencia guardada en el dispositivo; se lee después de hidratar.
    // eslint-disable-next-line react-hooks/set-state-in-effect
    setSound(read(SOUND_KEY) === "1");
  }, []);

  const notify = useCallback((t: Toast) => {
    const queued = { ...t, id: nextId.current++ };
    setQueue((c) => (t.priority ? [queued, ...c.filter((x) => !x.priority)] : [...c, queued]));
  }, []);

  const showBanner = useCallback((b: Banner) => {
    setReturnTo(`${location.pathname}${location.search}`);
    setBanner(b);
  }, []);

  const execute = useCallback(
    async <T,>(p: Promise<PanelResponse<T>>): Promise<PanelResponse<T>> => {
      try {
        const r = await p;
        if (!r.ok && r.error === "sesion_vencida") showBanner({ type: "sesion", text: SESSION_BANNER });
        else if (!r.ok && (r.error === "servicio_no_disponible" || r.error === "ocupado_reintentar")) showBanner({ type: "error", text: ERROR_BANNER });
        else if (r.ok) setBanner(null);
        return r;
      } catch {
        // Sin conexión: nada se marca como hecho.
        showBanner({ type: "error", text: ERROR_BANNER });
        return { ok: false, error: "servicio_no_disponible" };
      }
    },
    [showBanner],
  );

  const refresh = useCallback(async () => {
    if (isOpen.current) {
      pending.current = true;
      return;
    }
    pending.current = false;
    try {
      const r = await refreshAction();
      // Sesión vencida: la página lleva a Entrar y, después, vuelve a esta misma pantalla.
      if (!r.session) location.reload();
    } catch {}
  }, []);

  const openSheet = useCallback(
    (v: boolean) => {
      isOpen.current = v;
      if (!v && pending.current) void refresh();
    },
    [refresh],
  );

  useEffect(() => {
    const id = setInterval(() => {
      if (document.visibilityState === "visible") void refresh();
    }, REFRESH_MS);
    const handleBack = () => {
      if (document.visibilityState === "visible") void refresh();
    };
    document.addEventListener("visibilitychange", handleBack);
    return () => {
      clearInterval(id);
      document.removeEventListener("visibilitychange", handleBack);
    };
  }, [refresh]);

  const changeSound = useCallback((v: boolean) => {
    setSound(v);
    save(SOUND_KEY, v ? "1" : "0");
    if (v) {
      // El navegador solo deja sonar después de un toque: este es el toque.
      try {
        audio.current ??= new AudioContext();
        void audio.current.resume();
        playSound(audio.current);
      } catch {}
    }
  }, []);

  const soundRef = useRef(sound);
  useEffect(() => {
    soundRef.current = sound;
  }, [sound]);

  const recordRecent = useCallback(
    (items: RecentBooking[], today: string) => {
      if (!seen.current) {
        let previous: string[] | null = null;
        try {
          previous = JSON.parse(sessionStorage.getItem(SEEN_KEY) ?? "null");
        } catch {}
        // La primera vez que se abre el panel en esta pestaña, lo que ya está no es "nuevo".
        seen.current = new Set(previous ?? items.map((i) => i.id));
      }
      const newItems = items.filter((i) => !seen.current!.has(i.id));
      for (const i of items) seen.current.add(i.id);
      try {
        sessionStorage.setItem(SEEN_KEY, JSON.stringify([...seen.current].slice(-300)));
      } catch {}
      const fromWeb = newItems.filter((i) => i.source === "web");
      for (const i of fromWeb) notify({ text: `Nueva: ${i.name}, ${i.partySize} ${i.partySize === 1 ? "persona" : "personas"}, ${relativeDay(i.date, today)} ${i.time}` });
      if (fromWeb.length && soundRef.current) {
        try {
          audio.current ??= new AudioContext();
          void audio.current.resume().then(() => playSound(audio.current));
        } catch {}
      }
    },
    [notify],
  );

  const value = useMemo<Panel>(
    () => ({ notify, showBanner, execute, openSheet, sound, changeSound, recordRecent }),
    [notify, showBanner, execute, openSheet, sound, changeSound, recordRecent],
  );

  const current = queue[0];
  const closeToast = useCallback((id: number) => setQueue((c) => c.filter((x) => x.id !== id)), []);

  return (
    <Context.Provider value={value}>
      {banner ? (
        <div className="pn-banda" role="alert">
          <p>{banner.text}</p>
          {banner.type === "sesion" ? (
            <a className="pn-banda-accion" href={`/panel/entrar?vuelta=${encodeURIComponent(returnTo)}`}>
              Entrar de nuevo
            </a>
          ) : (
            <button type="button" className="pn-banda-accion" onClick={() => setBanner(null)}>
              Probá de nuevo
            </button>
          )}
        </div>
      ) : null}
      {children}
      <div className="pn-toasts" role="status" aria-live="polite">
        {current ? <ToastView key={current.id} toast={current} onEnd={() => closeToast(current.id)} /> : null}
      </div>
    </Context.Provider>
  );
}

/** Un toast: 6 s, en pausa mientras tiene el foco o el dedo encima. No roba el foco. */
function ToastView({ toast, onEnd }: { toast: QueuedToast; onEnd: () => void }) {
  const [paused, setPaused] = useState(false);
  const rest = useRef(TOAST_DURATION);
  useEffect(() => {
    if (paused) return;
    const start = Date.now();
    const id = setTimeout(onEnd, rest.current);
    return () => {
      clearTimeout(id);
      rest.current = Math.max(1500, rest.current - (Date.now() - start));
    };
  }, [paused, onEnd]);
  const pause = () => setPaused(true);
  const resume = () => setPaused(false);
  return (
    <div className="pn-toast" onPointerEnter={pause} onPointerLeave={resume} onFocus={pause} onBlur={resume}>
      <span>{toast.text}</span>
      {toast.action ? (
        <button
          type="button"
          aria-label={toast.action.name}
          onClick={() => {
            toast.action?.fn();
            onEnd();
          }}
        >
          {toast.action.label}
        </button>
      ) : null}
      {toast.link ? (
        <a href={toast.link.href} target="_blank" rel="noreferrer">
          {toast.link.label}
          <span className="sr-only"> (se abre en WhatsApp)</span>
        </a>
      ) : null}
    </div>
  );
}

/** Lo que cada página le cuenta al panel: las reservas creadas en las últimas 24 h (para el aviso de nueva). */
export function SyncRecent({ items, today }: { items: RecentBooking[]; today: string }) {
  const { recordRecent } = usePanel();
  useEffect(() => recordRecent(items, today), [items, today, recordRecent]);
  return null;
}
