import type { FilaConfig } from "@/features/config/tipos";
import type { Resultado } from "@/lib/resultado";
import type { Horario } from "./contrato";
import type { Reserva, Snapshot } from "./tipos";

type NoDisponible = "servicio_no_disponible";

export interface HorariosRepo {
  leerHorarios(): Promise<Resultado<Horario[], NoDisponible>>;
}

/** Lo que se lee sin caché dentro del candado (AD-3). Config llega en filas: la arma features/config. */
export type LecturaCompleta = Snapshot & { horarios: Horario[]; config: FilaConfig[] };

/** Columnas de Reservas que una operación de este spec puede cambiar (AD-14: solo las celdas que cambian). */
export type CambiosReserva = Partial<Pick<Reserva, "estado" | "avisoError" | "actualizadoEn">>;

export interface ReservasRepo {
  /** Para mostrar: Mesas (600 s), Reservas y Bloqueos (60 s), con caché (AD-10). */
  leerSnapshot(): Promise<Resultado<Snapshot, NoDisponible>>;
  /** Para decidir: lectura sin caché de Reservas, Bloqueos, Horarios, Mesas y Config. Solo bajo el candado. */
  leerParaEscribir(): Promise<Resultado<LecturaCompleta, NoDisponible>>;
  /** Agrega una fila a Reservas. Solo bajo el candado. */
  agregarReserva(r: Reserva): Promise<Resultado<null, NoDisponible>>;
  /** Cambia celdas de la fila con ese id. Solo bajo el candado. */
  actualizarReserva(id: string, cambios: CambiosReserva): Promise<Resultado<null, NoDisponible>>;
}

/** Candado único `lock:<entorno>:reservas` (AD-3): SET NX PX con token, se suelta con compare-and-delete. */
export interface Candado {
  /** Devuelve el token si lo tomó, null si está ocupado. */
  tomar(clave: string, ms: number): Promise<string | null>;
  soltar(clave: string, token: string): Promise<void>;
  /** Suma un intento en la ventana y devuelve cuántos van (límite por IP de AD-15). */
  contar(clave: string, ventanaSeg: number): Promise<number>;
}
