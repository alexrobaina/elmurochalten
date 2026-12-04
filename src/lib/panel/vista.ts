// Lo que cada página del panel arma con los datos leídos: el contexto de los componentes cliente, las reservas
// recientes (aviso de nueva) y los avisos (el punto de la barra).
import type { ContextoPanel, Reciente } from "@/components/panel/tipos";
import { armarAvisos } from "@/features/reservas/tablero";
import { fechaEnChalten, sumarDias } from "@/lib/fechas";
import type { DatosPanel } from "./datos";

export function contextoDe(d: DatosPanel): ContextoPanel {
  const hoy = fechaEnChalten(d.ahora);
  const ayer = sumarDias(hoy, -1);
  return {
    mesas: d.snapshot.mesas,
    reservas: d.snapshot.reservas.filter((r) => r.estado === "confirmada" && r.fecha >= ayer),
    bloqueos: d.snapshot.bloqueos.filter((b) => b.estado === "activo" && b.hasta >= ayer),
    horarios: d.horarios,
    tolerancia: d.config.tolerancia_min,
    hoy,
    ahora: d.ahora.toISOString(),
  };
}

const DIA_MS = 24 * 60 * 60 * 1000;

export function recientesDe(d: DatosPanel): Reciente[] {
  const desde = d.ahora.getTime() - DIA_MS;
  return d.snapshot.reservas
    .filter((r) => Date.parse(r.creadoEn) >= desde)
    .map((r) => ({ id: r.id, nombre: r.nombre, personas: r.personas, fecha: r.fecha, hora: r.hora, origen: r.origen }));
}

export const avisosDe = (d: DatosPanel) => armarAvisos(d.snapshot, d.config, d.ahora);
