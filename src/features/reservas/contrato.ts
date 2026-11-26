// Borde entre la interfaz y las reservas (AD-15). Lo usan el widget, la server action
// y, más adelante, el servicio de reservas con candado (spec de reservas).
// Este archivo no importa nada de servidor: el widget lo usa en el navegador.
import { diaSemana, fechaEnChalten, instante, sumarDias, sumarMinutos } from "@/lib/fechas";
import type { Idioma } from "@/lib/i18n";
import { falla, ok, type Resultado } from "@/lib/resultado";
import type { Config } from "@/features/config/tipos";

export const CODIGOS_ERROR = [
  "sin_cupo",
  "fuera_de_ventana",
  "grupo_grande",
  "datos_invalidos",
  "ocupado_reintentar",
  "servicio_no_disponible",
] as const;
export type CodigoError = (typeof CODIGOS_ERROR)[number];

/** Hoja Horarios: a qué horas se puede llegar cada día. `diaSemana` 1 = lunes … 7 = domingo. */
export type Horario = { diaSemana: number; hora: string; activo: boolean };

/** Entrada de crearReserva. Todo es obligatorio salvo `nota`. */
export type EntradaReserva = {
  /** ULID generado en el formulario; es el `id` de la reserva y se deduplica dentro del candado. */
  clave: string;
  fecha: string;
  hora: string;
  personas: number;
  nombre: string;
  /** E.164 (país por defecto AR). */
  telefono: string;
  email: string;
  idioma: Idioma;
  nota?: string;
};

export type ResumenReserva = Pick<EntradaReserva, "fecha" | "hora" | "personas" | "nombre" | "nota">;

/** Lo que devuelve la server action del widget. */
export type EstadoReserva =
  | { estado: "inicial" }
  | { estado: "confirmada"; reserva: ResumenReserva }
  | {
      estado: "error";
      error: CodigoError;
      /** Con servicio_no_disponible o grupo_grande: link wa.me con la reserva escrita. */
      whatsapp?: string;
      reserva?: ResumenReserva;
      /** Campos con problemas (datos_invalidos). */
      campos?: string[];
      /** Lo que escribió la persona, para no perderlo al volver a mostrar el formulario. */
      valores?: Record<string, string>;
    };

export type ConfigReservas = Pick<
  Config,
  "capacidad_salon" | "max_personas_reserva" | "dias_reserva_max" | "minutos_anticipacion_min"
>;

export type ContextoDisponibilidad = { horarios: Horario[]; config: ConfigReservas; ahora: Date };

/** Días que ofrece el widget: de hoy + minutos_anticipacion_min a hoy + dias_reserva_max. */
export function ventanaReserva(ahora: Date, config: ConfigReservas): { desde: string; hasta: string } {
  const hoy = fechaEnChalten(ahora);
  return {
    desde: fechaEnChalten(sumarMinutos(ahora, config.minutos_anticipacion_min)),
    hasta: sumarDias(hoy, config.dias_reserva_max),
  };
}

/** Horas de llegada activas para un día de la semana, ordenadas y sin repetir. */
export function horasDelDia(horarios: Horario[], dia: number): string[] {
  return [...new Set(horarios.filter((h) => h.activo && h.diaSemana === dia).map((h) => h.hora))].sort();
}

/**
 * consultarDisponibilidad(fecha, personas): los horarios con lugar.
 * Por ahora sale solo de Horarios y Config; el spec de reservas suma la ocupación (AD-4) y los bloqueos.
 */
export function consultarDisponibilidad(
  fecha: string,
  personas: number,
  { horarios, config, ahora }: ContextoDisponibilidad,
): Resultado<string[], CodigoError> {
  if (!Number.isInteger(personas) || personas < 1) return falla("datos_invalidos");
  if (personas > config.max_personas_reserva) return falla("grupo_grande");
  const { desde, hasta } = ventanaReserva(ahora, config);
  if (!/^\d{4}-\d{2}-\d{2}$/.test(fecha)) return falla("datos_invalidos");
  if (fecha < desde || fecha > hasta) return falla("fuera_de_ventana");
  if (config.capacidad_salon !== null && personas > config.capacidad_salon) return falla("sin_cupo");
  const limite = sumarMinutos(ahora, config.minutos_anticipacion_min).getTime();
  return ok(horasDelDia(horarios, diaSemana(fecha)).filter((h) => instante(fecha, h).getTime() >= limite));
}
