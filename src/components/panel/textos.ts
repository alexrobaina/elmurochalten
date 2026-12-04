// Textos del panel (solo español, AD-8) que dependen de un resultado: errores, fechas cortas y nombres de días.
// Los de EXPERIENCE.md, tal cual. Sin nada de servidor: lo usan los componentes cliente.
import type { CodigoAccion } from "@/app/(panel)/panel/acciones";
import type { DetallePanel } from "@/features/reservas/eleccion";
import { horaCorta, mesasTexto } from "@/features/reservas/tablero";
import { formatearFecha, sumarDias } from "@/lib/fechas";
import type { Idioma } from "@/lib/i18n";

export const IDIOMA_NOMBRE: Record<Idioma, string> = { es: "español", en: "inglés", fr: "francés" };
export const IDIOMA_OPCION: Record<Idioma, string> = { es: "Español", en: "English", fr: "Français" };

export const BANDA_ERROR = "No pudimos guardar. Probá de nuevo.";
export const BANDA_SESION = "Se cerró la sesión. Entrá de nuevo: el último cambio no se guardó.";
export const DIA_CERRADO = "Ese día está cerrado a esa hora. Abrilo en Semana para cargar la reserva.";

const mayuscula = (s: string) => s.charAt(0).toUpperCase() + s.slice(1);

/** "Viernes 27 de noviembre". */
export const fechaLarga = (fecha: string) => mayuscula(formatearFecha(fecha, "es-AR", { weekday: "long", day: "numeric", month: "long" }).replace(",", ""));
/** "viernes 27 de noviembre". */
export const fechaLargaMinuscula = (fecha: string) => formatearFecha(fecha, "es-AR", { weekday: "long", day: "numeric", month: "long" }).replace(",", "");
/** "hoy", "mañana", "ayer" o "sáb 28/11". */
export function diaRelativo(fecha: string, hoy: string): string {
  if (fecha === hoy) return "hoy";
  if (fecha === sumarDias(hoy, 1)) return "mañana";
  if (fecha === sumarDias(hoy, -1)) return "ayer";
  const [, m, d] = fecha.split("-").map(Number);
  return `${formatearFecha(fecha, "es-AR", { weekday: "short" }).replace(".", "")} ${d}/${m}`;
}

const mesaFrase = (mesa?: string) => (mesa ? mesasTexto({ mesaId: mesa }).replace(/^m/, "M") : "La mesa");

const CAMPO: Record<string, string> = {
  fecha: "día",
  hora: "hora",
  personas: "personas",
  nombre: "nombre",
  telefono: "teléfono",
  email: "mail",
  nota: "nota",
  mesa: "mesa",
  desde: "desde",
  hasta: "hasta",
  horas: "horas",
};
export const nombreCampo = (c: string) => CAMPO[c] ?? c;

/** "Revisá 2 datos: teléfono y mail." */
export function resumenCampos(campos: string[]): string {
  const n = campos.map(nombreCampo);
  if (n.length === 1) return `Revisá el dato: ${n[0]}.`;
  return `Revisá ${n.length} datos: ${n.slice(0, -1).join(", ")} y ${n[n.length - 1]}.`;
}

/**
 * El error de una acción, escrito. `contexto` cambia la frase de "sin mesa": en Nueva se eligen mesas y se fuerza;
 * en Editar se elige otra mesa; al deshacer, "No pudimos deshacer…".
 */
export function textoError(error: CodigoAccion, d: DetallePanel = {}, contexto: "nueva" | "editar" | "deshacer" | "otro" = "otro"): string {
  const hora = d.hora ? horaCorta(d.hora) : "esa hora";
  switch (error) {
    case "sin_cupo":
    case "grupo_grande":
      if (contexto === "deshacer") return `No pudimos deshacer: ${mesaFrase(d.mesa).toLowerCase()} ya está ocupada. Elegí otra.`;
      if (contexto === "nueva") return `No hay mesa libre para ${d.personas ?? ""} a las ${hora}. Elegí mesas y forzá.`;
      return `No hay mesa para ${d.personas ?? ""} a las ${hora}. Elegí otra mesa o forzá.`;
    case "mesa_ocupada":
      if (d.motivo === "varias") return "Para juntar mesas, tocá Forzar: la reserva queda forzada.";
      if (d.motivo === "capacidad") return `${mesaFrase(d.mesa)} no es para ${d.personas}. Elegí otra o forzá.`;
      return `${mesaFrase(d.mesa)} está ocupada a las ${hora}. Elegí otra o forzá.`;
    case "dia_cerrado":
      return DIA_CERRADO;
    case "datos_invalidos":
      return d.campos?.length ? resumenCampos(d.campos) : "Revisá los datos.";
    case "no_encontrada":
      return "No encontramos esa reserva. Tocá Actualizar datos en Avisos.";
    case "transicion_invalida":
      return "Esa reserva cambió mientras tanto. Cerrá la hoja y volvé a abrirla.";
    case "fuera_de_servicio":
      if (contexto === "editar") return "Esa reserva es de un día que ya pasó: no se edita.";
      return "Llegaron, Mesa liberada y No vino son solo para reservas de hoy o de ayer.";
    case "sin_llegada":
      return "Primero marcá Llegaron.";
    case "sesion_vencida":
      return BANDA_SESION;
    default:
      return BANDA_ERROR;
  }
}
