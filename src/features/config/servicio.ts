import { parsePhoneNumberFromString } from "libphonenumber-js/min";
import { log } from "@/lib/log";
import { CLAVES_CONFIG, CONFIG_POR_DEFECTO, type ClaveConfig, type Config, type FilaConfig } from "./tipos";
import type { ConfigRepo } from "./puerto";

const ENTEROS = ["max_personas_reserva", "tolerancia_min", "dias_reserva_max", "minutos_anticipacion_min"] as const;
const LIMITES: Record<(typeof ENTEROS)[number], [number, number]> = {
  max_personas_reserva: [1, 100],
  tolerancia_min: [0, 240],
  dias_reserva_max: [1, 365],
  minutos_anticipacion_min: [0, 60 * 24 * 7],
};

const esClave = (c: string): c is ClaveConfig => (CLAVES_CONFIG as readonly string[]).includes(c);

/** Arma la Config desde las filas de la hoja; lo que falta o es inválido toma el valor por defecto. */
export function armarConfig(filas: FilaConfig[]): Config {
  const config: Config = { ...CONFIG_POR_DEFECTO, panel_emails: [] };
  for (const { clave, valor } of filas) {
    const v = valor.trim();
    if (!esClave(clave)) {
      log({ evento: "config_clave_desconocida", clave });
      continue;
    }
    if (v === "") continue;
    if ((ENTEROS as readonly string[]).includes(clave)) {
      const k = clave as (typeof ENTEROS)[number];
      const n = Number(v);
      const [min, max] = LIMITES[k];
      if (Number.isInteger(n) && n >= min && n <= max) config[k] = n;
      else log({ evento: "config_valor_invalido", clave });
      continue;
    }
    switch (clave) {
      case "whatsapp": {
        // E.164 sin el "+" (lo que pide wa.me), con Argentina como país por defecto.
        const n = parsePhoneNumberFromString(v, "AR");
        if (n?.isValid()) config.whatsapp = n.number.slice(1);
        else log({ evento: "config_valor_invalido", clave });
        break;
      }
      case "instagram": {
        // Acepta "@usuario", "usuario" o la URL del perfil (con o sin https:// y www.).
        const usuario = v
          .replace(/^https?:\/\//i, "")
          .replace(/^www\./i, "")
          .replace(/^instagram\.com\//i, "")
          .replace(/^@/, "")
          .replace(/[/?#].*$/, "");
        if (/^[\w.]{1,30}$/.test(usuario)) config.instagram = `https://instagram.com/${usuario}`;
        else log({ evento: "config_valor_invalido", clave });
        break;
      }
      case "panel_emails":
        // En minúsculas: la lista del panel se compara sin importar cómo se escribió el mail (AD-8).
        config.panel_emails = v.toLowerCase().split(/[\s,;]+/).filter(Boolean);
        break;
      default:
        config[clave as "mail_restaurante"] = v;
    }
  }
  return config;
}

/** Config con valores por defecto aunque la planilla no responda. */
export async function getConfig(repo: ConfigRepo): Promise<{ config: Config; disponible: boolean }> {
  const r = await repo.leerConfig();
  if (!r.ok) return { config: { ...CONFIG_POR_DEFECTO }, disponible: false };
  return { config: armarConfig(r.data), disponible: true };
}
