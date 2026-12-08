"use client";
// What all panel screens share: the error banner, the toast queue (with undo), the refresh every
// 60 s and on returning to the tab, the new-booking notice and the optional sound (Web Audio).
// Lives in the layout: it doesn't read the session (each page and each action verifies it on the server).
import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from "react";
import { refreshAction } from "@/app/(panel)/panel/actions";
import { ERROR_BANNER, SESSION_BANNER, relativeDay } from "./texts";
import type { RecentBooking } from "./types";

export type Toast = {
  text: string;
  /** The toast's button (Deshacer, Cambiar mesa). `name` is its full accessible name. */
  action?: { label: string; name: string; fn: () => void };
  /** The toast's link (WhatsApp). */
  link?: { label: string; href: string };
  /** Undo toasts go first in the queue. */
  priority?: boolean;
};
type QueuedToast = Toast & { id: number };
/** Any panel action's response (bookings or menu): `{ ok, data } | { ok: false, error, detail? }`. */
type ActionResponse = { ok: true } | { ok: false; error: string };
type Banner = { type: "error" | "session"; text: string } | null;

type Panel = {
  notify: (t: Toast) => void;
  showBanner: (b: Banner) => void;
  /** Runs an action: on expired session or spreadsheet down it shows the banner; the caller handles other errors. */
  execute: <R extends ActionResponse>(p: Promise<R>) => Promise<R>;
  /** While a sheet is open, the refresh waits (its content doesn't change). */
  openSheet: (isOpen: boolean) => void;
  sound: boolean;
  changeSound: (v: boolean) => void;
  recordRecent: (items: RecentBooking[], today: string) => void;
};

const Context = createContext<Panel | null>(null);

export function usePanel(): Panel {
  const c = useContext(Context);
  if (!c) throw new Error("usePanel outside PanelClient");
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
    // Two short, soft notes: audible in the kitchen without sounding like an alarm.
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
    // Preference stored on the device; read after hydration.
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
    async <R extends ActionResponse>(p: Promise<R>): Promise<R> => {
      try {
        const r = await p;
        if (!r.ok && r.error === "session_expired") showBanner({ type: "session", text: SESSION_BANNER });
        else if (!r.ok && (r.error === "service_unavailable" || r.error === "busy_retry")) showBanner({ type: "error", text: ERROR_BANNER });
        else if (r.ok) setBanner(null);
        return r;
      } catch {
        // Offline: nothing is marked as done.
        showBanner({ type: "error", text: ERROR_BANNER });
        return { ok: false, error: "service_unavailable" } as R;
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
      // Session expired: the page goes to Entrar and then comes back to this same screen.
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
      // The browser only allows sound after a tap: this is the tap.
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
        // The first time the panel opens in this tab, what's already there isn't "new".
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
        <div className="pn-banner" role="alert">
          <p>{banner.text}</p>
          {banner.type === "session" ? (
            <a className="pn-banner-action" href={`/panel/entrar?vuelta=${encodeURIComponent(returnTo)}`}>
              Entrar de nuevo
            </a>
          ) : (
            <button type="button" className="pn-banner-action" onClick={() => setBanner(null)}>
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

/** A toast: 6 s, paused while it has focus or a finger on it. Doesn't steal focus. */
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

/** What each page reports to the panel: bookings created in the last 24 h (for the new-booking notice). */
export function SyncRecent({ items, today }: { items: RecentBooking[]; today: string }) {
  const { recordRecent } = usePanel();
  useEffect(() => recordRecent(items, today), [items, today, recordRecent]);
  return null;
}
