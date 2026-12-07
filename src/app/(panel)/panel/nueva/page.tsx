// Panel · Nueva (Flujo 4): una reserva que llegó por teléfono o WhatsApp.
import type { Metadata } from "next";
import { Suspense } from "react";
import { BarraPanel } from "@/components/panel/PanelBar";
import { BandaLectura, Cargando, Encabezado } from "@/components/panel/Header";
import { FormReserva } from "@/components/panel/BookingForm";
import { SincronizarRecientes } from "@/components/panel/PanelClient";
import { hayAvisos } from "@/features/bookings/board";
import { esFecha } from "@/lib/dates";
import { cargarPanel } from "@/lib/panel/data";
import { requerirSesion } from "@/lib/panel/session";
import { avisosDe, contextoDe, recientesDe } from "@/lib/panel/view";

export const metadata: Metadata = { title: "Nueva reserva" };

type Props = { searchParams: Promise<{ dia?: string | string[] }> };

export default function Page({ searchParams }: Props) {
  return (
    <Suspense fallback={<Cargando titulo="Nueva reserva" />}>
      <Contenido searchParams={searchParams} />
    </Suspense>
  );
}

async function Contenido({ searchParams }: Props) {
  const { dia } = await searchParams;
  const { configCaida } = await requerirSesion("/panel/nueva");
  const lectura = configCaida ? ({ ok: false } as const) : await cargarPanel();
  if (!lectura.ok) {
    return (
      <div className="pn-app" id="pn-app">
        <BandaLectura />
        <main className="pn-main">
          <Encabezado titulo="Nueva reserva" />
        </main>
        <BarraPanel actual="nueva" hayAvisos={false} />
      </div>
    );
  }
  const d = lectura.datos;
  const contexto = contextoDe(d);
  const fecha = typeof dia === "string" && esFecha(dia) && dia >= contexto.hoy ? dia : contexto.hoy;
  return (
    <div className="pn-app" id="pn-app">
      <main className="pn-main">
        <Encabezado titulo="Nueva reserva" />
        <FormReserva modo="nueva" contexto={contexto} fechaInicial={fecha} />
      </main>
      <BarraPanel actual="nueva" hayAvisos={hayAvisos(avisosDe(d))} />
      <SincronizarRecientes items={recientesDe(d)} hoy={contexto.hoy} />
    </div>
  );
}
