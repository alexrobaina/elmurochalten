// Ajustes screen texts that depend on a result (Spanish only, AD-8): the error of an action and the ones under each
// field. Nothing server-side: the client screen and its tests use it.
import type { SettingsActionError } from "@/app/(panel)/panel/ajustes/actions";
import type { SettingsErrorDetail } from "@/features/settings/editor";
import { ERROR_BANNER } from "./texts";

const ERROR_FIELD: Record<string, string> = {
  hora: "hora",
  id: "número de mesa",
  nombre: "nombre",
  min_personas: "mínimo de personas",
  max_personas: "máximo de personas",
  foto: "foto",
  max_personas_reserva: "máximo de personas por reserva",
  tolerancia_min: "tolerancia",
  dias_reserva_max: "días hacia adelante",
  minutos_anticipacion_min: "anticipación mínima",
  mail_restaurante: "mail",
  whatsapp: "WhatsApp",
  instagram: "Instagram",
  horario_atencion_es: "horario en español",
  horario_atencion_en: "horario en inglés",
  horario_atencion_fr: "horario en francés",
  horario_atencion_de: "horario en alemán",
  horario_atencion_pt: "horario en portugués",
  horario_atencion_zh: "horario en chino",
  horario_atencion_ru: "horario en ruso",
  horario_atencion_he: "horario en hebreo",
  idiomas: "idiomas de la web",
  plato_destacado: "plato de la casa",
};

export const andList = (items: string[]) => (items.length <= 1 ? (items[0] ?? "") : `${items.slice(0, -1).join(", ")} y ${items[items.length - 1]}`);

export const BUSY_TEXT = "Justo se está guardando una reserva. Probá de nuevo en unos segundos.";

export function settingsErrorText(error: SettingsActionError, detail: SettingsErrorDetail = {}): string {
  const fields = detail.fields ?? [];
  switch (error) {
    case "invalid_data":
      if (detail.reason === "duplicate") return fields.includes("id") ? "Ya hay una mesa con ese número. Elegí otro." : "Esa hora ya está.";
      if (fields.includes("foto") && fields.length === 1) return "Una mesa compartida necesita foto.";
      return fields.length ? `Revisá ${fields.length === 1 ? "el dato" : `${fields.length} datos`}: ${andList(fields.map((c) => ERROR_FIELD[c] ?? c))}.` : "Revisá los datos.";
    case "not_found":
      return "Eso ya no está en la planilla: alguien lo cambió. Cerrá y volvé a abrir Ajustes.";
    case "no_access":
      return "Tu mail no tiene acceso a los ajustes.";
    case "busy_retry":
      return BUSY_TEXT;
    default:
      return ERROR_BANNER;
  }
}

/** Error text under each flagged field, when the generic one would mislead. */
export function fieldErrors(detail: SettingsErrorDetail = {}): Record<string, string> {
  const out: Record<string, string> = {};
  for (const c of detail.fields ?? []) {
    if (c === "hora" && detail.reason === "duplicate") out.hora = "Esa hora ya está.";
    if (c === "id") out.id = detail.reason === "duplicate" ? "Ya hay una mesa con ese número." : "Un número o un nombre corto, sin comas ni signos.";
    if (c === "max_personas") out.max_personas = "Tiene que ser igual o mayor que el mínimo.";
    if (c === "foto") out.foto = "Una mesa compartida necesita foto.";
  }
  return out;
}
