import { DEFAULT_ENABLED, type Locale } from "@/lib/i18n";

// Configuration registry (AD-16): the only valid keys of the Config sheet.
export const CONFIG_KEYS = [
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
  "horario_atencion_de",
  "horario_atencion_pt",
  "horario_atencion_zh",
  "horario_atencion_ru",
  "horario_atencion_he",
  "idiomas",
  "plato_destacado",
  "panel_emails",
  "carta_emails",
] as const;

export type ConfigKey = (typeof CONFIG_KEYS)[number];

/** The integer keys and their limits (inclusive). Shared by buildConfig and the panel's Ajustes form (AD-21). */
export const INTEGER_KEYS = ["max_personas_reserva", "tolerancia_min", "dias_reserva_max", "minutos_anticipacion_min"] as const;
export type IntegerKey = (typeof INTEGER_KEYS)[number];
export const LIMITS: Record<IntegerKey, readonly [number, number]> = {
  max_personas_reserva: [1, 100],
  tolerancia_min: [0, 240],
  dias_reserva_max: [1, 365],
  minutos_anticipacion_min: [0, 60 * 24 * 7],
};

export type ConfigRow = { clave: string; valor: string };

export type Config = {
  /** Larger parties → WhatsApp. Matches the largest web-bookable table (AD-4). */
  max_personas_reserva: number;
  /** Minutes the table is held after the booking time (AD-5, AD-6). */
  tolerancia_min: number;
  dias_reserva_max: number;
  minutos_anticipacion_min: number;
  mail_restaurante: string;
  /** Digits only, with country code (for wa.me). Empty if not set. */
  whatsapp: string;
  /** Full profile URL. Empty if not set. */
  instagram: string;
  horario_atencion_es: string;
  horario_atencion_en: string;
  horario_atencion_fr: string;
  horario_atencion_de: string;
  horario_atencion_pt: string;
  horario_atencion_zh: string;
  horario_atencion_ru: string;
  horario_atencion_he: string;
  /** The site's languages (AD-9): Spanish always first, then the ones the owner switched on, in LOCALES order. */
  idiomas: Locale[];
  plato_destacado: string;
  panel_emails: string[];
  /** Who edits the menu from the panel (AD-21), besides PANEL_EMAILS_ADMIN. Lowercase. */
  carta_emails: string[];
};

export const DEFAULT_CONFIG: Config = {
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
  horario_atencion_de: "",
  horario_atencion_pt: "",
  horario_atencion_zh: "",
  horario_atencion_ru: "",
  horario_atencion_he: "",
  idiomas: [...DEFAULT_ENABLED],
  plato_destacado: "",
  panel_emails: [],
  carta_emails: [],
};
