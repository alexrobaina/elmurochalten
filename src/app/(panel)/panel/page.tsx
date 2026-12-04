// Panel · Hoy (EXPERIENCE.md, Flujo 3): tablero de mesas del día, lista y hoja de acciones.
import type { Metadata } from "next";
import { Suspense } from "react";
import { BarraPanel } from "@/components/panel/BarraPanel";
import { BandaLectura, Cargando, Encabezado } from "@/components/panel/Encabezado";
import { SincronizarRecientes } from "@/components/panel/PanelCliente";
import { PantallaHoy } from "@/components/panel/PantallaHoy";
import { fechaLarga } from "@/components/panel/textos";
import { armarDia, hayAvisos } from "@/features/reservas/tablero";
import { esFecha, fechaEnChalten, sumarDias } from "@/lib/fechas";
import { cargarPanel } from "@/lib/panel/datos";
import { requerirSesion } from "@/lib/panel/sesion";
import { avisosDe, contextoDe, recientesDe } from "@/lib/panel/vista";

export const metadata: Metadata = { title: "Hoy" };

type Props = { searchParams: Promise<{ dia?: string | string[] }> };

export default function Page({ searchParams }: Props) {
  return (
    <Suspense fallback={<Cargando titulo="Hoy" />}>
      <Hoy searchParams={searchParams} />
    </Suspense>
  );
}

async function Hoy({ searchParams }: Props) {
  const { dia } = await searchParams;
  const pedido = typeof dia === "string" && esFecha(dia) ? dia : null;
  const { configCaida } = await requerirSesion(pedido ? `/panel?dia=${pedido}` : "/panel");
  const lectura = configCaida ? ({ ok: false } as const) : await cargarPanel();
  if (!lectura.ok) {
    return (
      <div className="pn-app" id="pn-app">
        <BandaLectura />
        <main className="pn-main">
          <Encabezado titulo="Hoy" />
        </main>
        <BarraPanel actual="hoy" hayAvisos={false} />
      </div>
    );
  }
  const d = lectura.datos;
  const hoy = fechaEnChalten(d.ahora);
  const fecha = pedido ?? hoy;
  const ayer = sumarDias(hoy, -1);
  const manana = sumarDias(hoy, 1);
  const actual = fecha === hoy ? "hoy" : fecha === ayer ? "ayer" : fecha === manana ? "manana" : "otra";
  const titulo = fechaLarga(fecha);
  const datosDia = armarDia({ fecha, horarios: d.horarios, snapshot: d.snapshot, config: d.config, ahora: d.ahora });
  return (
    <div className="pn-app" id="pn-app">
      <main className="pn-main pn-main-ancho">
        <Encabezado titulo={titulo} />
        <PantallaHoy dia={datosDia} contexto={contextoDe(d)} titulo={titulo} dias={{ ayer, hoy, manana, actual }} />
      </main>
      <BarraPanel actual="hoy" hayAvisos={hayAvisos(avisosDe(d))} />
      <SincronizarRecientes items={recientesDe(d)} hoy={hoy} />
    </div>
  );
}
