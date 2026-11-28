// Registro de configuración (AD-16): las únicas claves válidas de la hoja Config.
export const CLAVES_CONFIG = [
  "max_personas_reserva",
  "tolerancia_min",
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
  /** Más personas → WhatsApp. Coincide con la mesa web más grande (AD-4). */
  max_personas_reserva: number;
  /** Minutos que se guarda la mesa después de la hora (AD-5, AD-6). */
  tolerancia_min: number;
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
  max_personas_reserva: 4,
  tolerancia_min: 15,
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
