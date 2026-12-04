// Panel · Avisos: mails que fallaron, reservas en días cerrados, para revisar, filas con problemas, nuevas y
// cancelaciones.
import type { Metadata } from "next";
import { Suspense } from "react";
import { Avisos } from "@/components/panel/Avisos";
import { BarraPanel } from "@/components/panel/BarraPanel";
import { BandaLectura, Cargando, Encabezado } from "@/components/panel/Encabezado";
import { SincronizarRecientes } from "@/components/panel/PanelCliente";
import { hayAvisos } from "@/features/reservas/tablero";
import { cargarPanel } from "@/lib/panel/datos";
import { requerirSesion } from "@/lib/panel/sesion";
import { avisosDe, contextoDe, recientesDe } from "@/lib/panel/vista";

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
