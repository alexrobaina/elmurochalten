// Lo que cada página del panel le pasa a sus componentes cliente. Solo datos del equipo (la página verificó la
// sesión); al sitio público no le llega nada de esto.
import type { Horario } from "@/features/reservas/contrato";
import type { Bloqueo, Mesa, Reserva, Snapshot } from "@/features/reservas/tipos";

export type ContextoPanel = {
  mesas: Mesa[];
  /** Reservas confirmadas desde ayer: con esto se proponen mesas en Nueva y Editar (lo que decide es el servidor). */
  reservas: Reserva[];
  bloqueos: Bloqueo[];
  horarios: Horario[];
  tolerancia: number;
  hoy: string;
  /** ISO del reloj del panel en el servidor. */
  ahora: string;
};

export const snapshotDe = (c: ContextoPanel, sin?: string): Snapshot => ({
  mesas: c.mesas,
  bloqueos: c.bloqueos,
  reservas: sin ? c.reservas.filter((r) => r.id !== sin) : c.reservas,
});

/** Para el aviso de reserva nueva: solo lo que dice el toast. */
export type Reciente = { id: string; nombre: string; personas: number; fecha: string; hora: string; origen: "web" | "panel" };
