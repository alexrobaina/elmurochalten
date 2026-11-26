// Registro de configuración (AD-16): las únicas claves válidas de la hoja Config.
export const CLAVES_CONFIG = [
  "capacidad_salon",
  "duracion_mesa_min",
  "max_personas_reserva",
  "dias_reserva_max",
  "minutos_anticipacion_min",
  "mail_restaurante",
  "whatsapp",
  "instagram",
  "horario_atencion_es",
  "horario_atencion_en",
  "horario_atencion_fr",
  "plato_destacado",
  "panel_emails",
] as const;

export type ClaveConfig = (typeof CLAVES_CONFIG)[number];

export type FilaConfig = { clave: string; valor: string };

export type Config = {
  capacidad_salon: number | null;
  duracion_mesa_min: number;
  max_personas_reserva: number;
  dias_reserva_max: number;
  minutos_anticipacion_min: number;
  mail_restaurante: string;
  /** Solo dígitos, con código de país (para wa.me). Vacío si no está cargado. */
  whatsapp: string;
  /** URL completa del perfil. Vacío si no está cargado. */
  instagram: string;
  horario_atencion_es: string;
  horario_atencion_en: string;
  horario_atencion_fr: string;
  plato_destacado: string;
  panel_emails: string[];
};

export const CONFIG_POR_DEFECTO: Config = {
  capacidad_salon: null,
  duracion_mesa_min: 105,
  max_personas_reserva: 8,
  dias_reserva_max: 30,
  minutos_anticipacion_min: 120,
  mail_restaurante: "",
  whatsapp: "",
  instagram: "",
  horario_atencion_es: "",
  horario_atencion_en: "",
  horario_atencion_fr: "",
  plato_destacado: "",
  panel_emails: [],
};
