// Panel · Semana (AD-19, Flujo 5): abrir y cerrar días, cerrar varios días y cerrar unas horas.
import type { Metadata } from "next";
import { Suspense } from "react";
import { BarraPanel } from "@/components/panel/PanelBar";
import { BandaLectura, Cargando, Encabezado } from "@/components/panel/Header";
import { SincronizarRecientes } from "@/components/panel/PanelClient";
import { Semana } from "@/components/panel/Week";
import { armarSemana, hayAvisos } from "@/features/bookings/board";
import { cargarPanel } from "@/lib/panel/data";
import { requerirSesion } from "@/lib/panel/session";
import { avisosDe, contextoDe, recientesDe } from "@/lib/panel/view";

export const metadata: Metadata = { title: "Semana" };

export default function Page() {
  return (
    <Suspense fallback={<Cargando titulo="Semana" />}>
      <Contenido />
    </Suspense>
  );
}

async function Contenido() {
  const { configCaida } = await requerirSesion("/panel/semana");
  const lectura = configCaida ? ({ ok: false } as const) : await cargarPanel();
  if (!lectura.ok) {
    return (
      <div className="pn-app" id="pn-app">
        <BandaLectura />
        <main className="pn-main">
          <Encabezado titulo="Semana" />
        </main>
        <BarraPanel actual="semana" hayAvisos={false} />
      </div>
    );
  }
  const d = lectura.datos;
  const contexto = contextoDe(d);
  return (
    <div className="pn-app" id="pn-app">
      <main className="pn-main">
        <Encabezado titulo="Semana" />
        <p className="pn-texto pn-bajada">Los próximos {d.config.dias_reserva_max} días. La web lo ve en su próxima carga.</p>
        <Semana dias={armarSemana(d.horarios, d.snapshot, d.config, d.ahora)} contexto={contexto} />
      </main>
      <BarraPanel actual="semana" hayAvisos={hayAvisos(avisosDe(d))} />
      <SincronizarRecientes items={recientesDe(d)} hoy={contexto.hoy} />
    </div>
  );
}
