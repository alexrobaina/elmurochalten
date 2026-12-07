"use client";
// If something breaks while building a panel screen: the panel's error band, never the generic page.
// "Probá de nuevo" (Try again) requests the screen again (retry); if this Next version lacks it, reset().
import Link from "next/link";
import { Header } from "@/components/panel/Header";

export default function Error({ retry, reset }: { error: Error & { digest?: string }; retry?: () => void; reset?: () => void }) {
  return (
    <div className="pn-app">
      <div className="pn-banner pn-banner-fixed" role="alert">
        <p>No pudimos mostrar esta pantalla. Probá de nuevo.</p>
        <button type="button" className="pn-banner-action" onClick={() => (retry ?? reset)?.()}>
          Probá de nuevo
        </button>
      </div>
      <main className="pn-main">
        <Header title="El Muro · panel" signOut={false} />
        <p className="pn-text">
          Si sigue pasando, <Link href="/panel">volvé a Hoy</Link>.
        </p>
      </main>
    </div>
  );
}
