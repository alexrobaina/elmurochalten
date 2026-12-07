"use client";
// Si algo se rompe al armar una pantalla del panel: la banda de error del panel, nunca la página genérica.
// "Probá de nuevo" vuelve a pedir la pantalla (retry); si esta versión de Next no lo trae, reset().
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
