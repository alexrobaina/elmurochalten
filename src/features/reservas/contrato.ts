// Borde entre la interfaz y las reservas (AD-15). Lo usan el widget, la server action y el servicio.
// Este archivo no importa nada de servidor: el widget lo usa en el navegador.
import { fechaEnChalten, instante, sumarDias, sumarMinutos } from "@/lib/fechas";
import type { Idioma } from "@/lib/i18n";
import type { Config } from "@/features/config/tipos";

export const CODIGOS_ERROR = [
  "sin_cupo",
  "solo_compartida",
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
  /** E.164. */
  telefono: string;
  email: string;
  idioma: Idioma;
  nota?: string;
  /** FALSE por defecto: nadie se sienta en una compartida sin haberlo aceptado. */
  acepta_compartida: boolean;
};

export type ResumenReserva = Pick<EntradaReserva, "fecha" | "hora" | "personas" | "nombre" | "nota">;

/** Lo que el sitio público sabe de una reserva confirmada: nunca el número de mesa (AD-4, AD-6). */
export type ReservaTicket = {
  id: string;
  fecha: string;
  hora: string;
  personas: number;
  nombre: string;
  email: string;
  idioma: Idioma;
  compartida: boolean;
  /** URL de la foto de la mesa compartida. */
  foto?: string;
  /** Página de la reserva, con firma (linkCancelacion). */
  linkCancelacion: string;
};

// Ventana del widget (AD-15): por cada día, su estado y el de cada horario, para unas personas.
export type EstadoDia = "libre" | "compartida" | "completo" | "cerrado" | "no_abre";
export type EstadoHora = "libre" | "compartida" | "completo" | "bloqueada" | "pasada";
export type HoraVentana = { hora: string; estado: EstadoHora; compartida: boolean };
/** `foto`: clave del manifiesto (en el servicio) o URL (en el widget) de la mesa compartida. */
export type DiaVentana = { fecha: string; estado: EstadoDia; horas: HoraVentana[]; foto?: string };
/** `grupoGrande`: ninguna mesa web activa admite a esas personas (sale por WhatsApp). */
export type VentanaPersonas = { grupoGrande: boolean; dias: DiaVentana[] };
/** De 1 a `max_personas_reserva` personas: el widget no vuelve al servidor al cambiar las personas. */
export type VentanaPorPersonas = Record<number, VentanaPersonas>;

/** Lo que devuelve la server action del widget. */
export type EstadoReserva =
  | { estado: "inicial" }
  | { estado: "confirmada"; reserva: ReservaTicket }
  | {
      estado: "error";
      error: CodigoError;
      /** Con servicio_no_disponible, grupo_grande u ocupado_reintentar: link wa.me con la reserva escrita. */
      whatsapp?: string;
      reserva?: ResumenReserva;
      /** Campos con problemas (datos_invalidos). */
      campos?: string[];
      /** Lo que escribió la persona, para no perderlo al volver a mostrar el formulario. */
      valores?: Record<string, string>;
      /** Ventana recalculada con la lectura del candado (sin_cupo, solo_compartida, fuera_de_ventana). */
      ventana?: VentanaPorPersonas;
      /** solo_compartida: URL de la foto de la mesa. */
      foto?: string;
    };

export type ConfigReservas = Pick<Config, "max_personas_reserva" | "dias_reserva_max" | "minutos_anticipacion_min" | "tolerancia_min">;
type ConfigVentana = Pick<ConfigReservas, "dias_reserva_max" | "minutos_anticipacion_min">;

/** Días que ofrece el widget: de hoy + minutos_anticipacion_min a hoy + dias_reserva_max. */
export function ventanaReserva(ahora: Date, config: ConfigVentana): { desde: string; hasta: string } {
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

/** Una hora dentro de la anticipación ya no se reserva online: "vení directo". */
export function esPasada(fecha: string, hora: string, ahora: Date, config: Pick<ConfigReservas, "minutos_anticipacion_min">): boolean {
  return instante(fecha, hora).getTime() < sumarMinutos(ahora, config.minutos_anticipacion_min).getTime();
}

/**
 * Estado del día a partir de sus horas. Sin horas: no abre. Cuentan las horas que todavía se pueden reservar:
 * si alguna está libre, libre; si no, compartida; si todas están bloqueadas, cerrado; si no, completo.
 * Un día con todas sus horas pasadas devuelve null: sale de la tira.
 */
export function estadoDelDia(horas: HoraVentana[]): EstadoDia | null {
  if (horas.length === 0) return "no_abre";
  const vigentes = horas.filter((h) => h.estado !== "pasada");
  if (vigentes.length === 0) return null;
  if (vigentes.some((h) => h.estado === "libre")) return "libre";
  if (vigentes.some((h) => h.estado === "compartida")) return "compartida";
  if (vigentes.every((h) => h.estado === "bloqueada")) return "cerrado";
  return "completo";
}

/**
 * La ventana se calcula en el servidor y la página puede servirse un rato después. El navegador vuelve a aplicar
 * solo lo que depende del reloj, con las mismas funciones: saca los días fuera de la ventana, marca "pasada" la
 * hora que entró en la anticipación y recalcula el estado del día.
 */
export function ajustarVentana(v: VentanaPersonas, ahora: Date, config: ConfigVentana): VentanaPersonas {
  const { desde, hasta } = ventanaReserva(ahora, config);
  const dias: DiaVentana[] = [];
  for (const d of v.dias) {
    if (d.fecha < desde || d.fecha > hasta) continue;
    const horas = d.horas.map((h) =>
      h.estado !== "pasada" && esPasada(d.fecha, h.hora, ahora, config) ? { ...h, estado: "pasada" as const, compartida: false } : h,
    );
    const estado = estadoDelDia(horas);
    if (estado === null) continue;
    dias.push({ ...d, estado, horas });
  }
  return { grupoGrande: v.grupoGrande, dias };
}
