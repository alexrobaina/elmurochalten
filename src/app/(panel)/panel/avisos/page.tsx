// Panel · Avisos: mails que fallaron, reservas en días cerrados, para revisar, filas con problemas, nuevas y
// cancelaciones.
import type { Metadata } from "next";
import { Suspense } from "react";
import { Avisos } from "@/components/panel/Notices";
import { BarraPanel } from "@/components/panel/PanelBar";
import { BandaLectura, Cargando, Encabezado } from "@/components/panel/Header";
import { SincronizarRecientes } from "@/components/panel/PanelClient";
import { hayAvisos } from "@/features/bookings/board";
import { cargarPanel } from "@/lib/panel/data";
import { requerirSesion } from "@/lib/panel/session";
import { avisosDe, contextoDe, recientesDe } from "@/lib/panel/view";

export const metadata: Metadata = { title: "Avisos" };

export default function Page() {
  return (
    <Suspense fallback={<Cargando titulo="Avisos" />}>
      <Contenido />
    </Suspense>
  );
}

async function Contenido() {
  const { configCaida } = await requerirSesion("/panel/avisos");
  const lectura = configCaida ? ({ ok: false } as const) : await cargarPanel();
  if (!lectura.ok) {
    return (
      <div className="pn-app" id="pn-app">
        <BandaLectura />
        <main className="pn-main">
          <Encabezado titulo="Avisos" />
        </main>
        <BarraPanel actual="avisos" hayAvisos={false} />
      </div>
    );
  }
  const d = lectura.datos;
  const avisos = avisosDe(d);
  const contexto = contextoDe(d);
  return (
    <div className="pn-app" id="pn-app">
      <main className="pn-main">
        <Encabezado titulo="Avisos" />
        <Avisos avisos={avisos} contexto={contexto} />
      </main>
      <BarraPanel actual="avisos" hayAvisos={hayAvisos(avisos)} />
      <SincronizarRecientes items={recientesDe(d)} hoy={contexto.hoy} />
    </div>
  );
}
