import type { FilaConfig } from "@/features/config/tipos";
import type { Resultado } from "@/lib/resultado";
import type { Horario } from "./contrato";
import type { Bloqueo, ProblemaFila, Reserva, Snapshot } from "./tipos";

type NoDisponible = "servicio_no_disponible";

export interface HorariosRepo {
  leerHorarios(): Promise<Resultado<Horario[], NoDisponible>>;
}

/** Lo que se lee sin caché dentro del candado (AD-3). Config llega en filas: la arma features/config. */
export type LecturaCompleta = Snapshot & { horarios: Horario[]; config: FilaConfig[]; problemas: ProblemaFila[] };

/** Lectura para mostrar (AD-10), con las filas inválidas de todas las hojas para "Filas con problemas". */
export type SnapshotPanel = Snapshot & { problemas: ProblemaFila[] };

/**
 * Columnas de Reservas que el servicio puede cambiar (AD-14: solo las celdas que cambian). Vaciar una marca
 * (`llegoEn`, `liberadaEn`, `recordatorioEnviado`, `avisoError`, `nota`) es mandarla como `""`.
 */
export type CambiosReserva = Partial<
  Pick<
    Reserva,
    | "estado"
    | "avisoError"
    | "actualizadoEn"
    | "fecha"
    | "hora"
    | "personas"
    | "nombre"
    | "telefono"
    | "email"
    | "nota"
    | "mesaId"
    | "compartida"
    | "forzada"
    | "llegoEn"
    | "liberadaEn"
    | "recordatorioEnviado"
  >
>;

/**
 * Escritura en Bloqueos en una sola operación (AD-19): agrega filas nuevas y anula otras por id. En Sheets es un
 * único `batchUpdate`, así abrir un día dentro de un rango nunca deja el rango anulado sin sus tramos.
 */
export type CambiosBloqueos = { agregar?: Bloqueo[]; anular?: string[] };

export interface ReservasRepo {
  /** Para mostrar: Mesas (600 s), Reservas y Bloqueos (60 s), con caché (AD-10), y las filas con problemas. */
  leerSnapshot(): Promise<Resultado<SnapshotPanel, NoDisponible>>;
  /** Para decidir: lectura sin caché de Reservas, Bloqueos, Horarios, Mesas y Config. Solo bajo el candado. */
  leerParaEscribir(): Promise<Resultado<LecturaCompleta, NoDisponible>>;
  /** Agrega una fila a Reservas. Solo bajo el candado. */
  agregarReserva(r: Reserva): Promise<Resultado<null, NoDisponible>>;
  /** Cambia celdas de la fila con ese id (relee la celda `id` antes). Solo bajo el candado, después de leerParaEscribir. */
  actualizarReserva(id: string, cambios: CambiosReserva): Promise<Resultado<null, NoDisponible>>;
  /** Agrega una fila a Bloqueos. Solo bajo el candado. */
  agregarBloqueo(b: Bloqueo): Promise<Resultado<null, NoDisponible>>;
  /** Cambia el estado de un bloqueo (relee la celda `id` antes). Solo bajo el candado, después de leerParaEscribir. */
  actualizarBloqueo(id: string, cambios: Pick<Bloqueo, "estado">): Promise<Resultado<null, NoDisponible>>;
  /** Agrega y anula bloqueos en una sola escritura. Solo bajo el candado, después de leerParaEscribir. */
  escribirBloqueos(cambios: CambiosBloqueos): Promise<Resultado<null, NoDisponible>>;
}

/** Candado único `lock:<entorno>:reservas` (AD-3): SET NX PX con token, se suelta con compare-and-delete. */
export interface Candado {
  /** Devuelve el token si lo tomó, null si está ocupado. */
  tomar(clave: string, ms: number): Promise<string | null>;
  soltar(clave: string, token: string): Promise<void>;
  /** Suma un intento en la ventana y devuelve cuántos van (límite por IP de AD-15). */
  contar(clave: string, ventanaSeg: number): Promise<number>;
}
