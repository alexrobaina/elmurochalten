// Filas de Mesas, Reservas y Bloqueos ya parseadas (AD-4, AD-5, AD-19). Sin E/S.
// Las arma el parser de src/adapters/sheets/parsers.ts; los nombres siguen a las columnas, en camelCase.
import type { Idioma } from "@/lib/i18n";
import type { Config } from "@/features/config/tipos";
import type { Horario } from "./contrato";

/** Hoja Mesas: el cupo son las filas con `activo` TRUE (AD-4). La editan personas. */
export type Mesa = {
  /** Texto escrito por personas ("1", "7"), único y sin reutilizar. Nunca llega al sitio público. */
  id: string;
  nombre: string;
  orden: number;
  minPersonas: number;
  maxPersonas: number;
  compartida: boolean;
  web: boolean;
  activo: boolean;
  /** Clave del manifiesto de fotos; obligatoria si es compartida. */
  foto?: string;
};

export const ESTADOS_RESERVA = ["confirmada", "cancelada", "no_vino"] as const;
export type EstadoFila = (typeof ESTADOS_RESERVA)[number];

export const ORIGENES = ["web", "panel"] as const;
export type Origen = (typeof ORIGENES)[number];

/** Hoja Reservas: solo la escribe la app (AD-2). */
export type Reserva = {
  /** ULID: en la web es la `clave` del formulario. */
  id: string;
  fecha: string;
  hora: string;
  personas: number;
  nombre: string;
  /** E.164. */
  telefono: string;
  email: string;
  idioma: Idioma;
  nota?: string;
  /** Ids de Mesas separados por coma (varias solo con `forzada`, desde el panel). */
  mesaId: string;
  compartida: boolean;
  forzada: boolean;
  /** ISO UTC. */
  llegoEn?: string;
  /** ISO UTC. */
  liberadaEn?: string;
  estado: EstadoFila;
  origen: Origen;
  recordatorioEnviado?: string;
  avisoError?: string;
  creadoEn: string;
  actualizadoEn: string;
};

export const ESTADOS_BLOQUEO = ["activo", "anulado"] as const;

/** Hoja Bloqueos: rango de fechas; sin horas = días enteros (AD-19). */
export type Bloqueo = {
  id: string;
  desde: string;
  hasta: string;
  horaDesde?: string;
  horaHasta?: string;
  motivo?: string;
  estado: (typeof ESTADOS_BLOQUEO)[number];
  creadoPor?: string;
  creadoEn?: string;
};

/** Una fila inválida de cualquier hoja ("Filas con problemas" del panel, AD-13). `fila` 1 = encabezado. */
export type ProblemaFila = { hoja: string; fila: number; error: string };

/** Lo que decide un cupo: las filas de una misma lectura (AD-3). */
export type Snapshot = { mesas: Mesa[]; reservas: Reserva[]; bloqueos: Bloqueo[] };

/** Lectura sin caché dentro del candado: Reservas, Bloqueos, Horarios, Mesas y Config. */
export type SnapshotCompleto = Snapshot & { horarios: Horario[]; config: Config };

export type Canal = "web" | "panel";
