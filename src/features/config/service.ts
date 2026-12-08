import { parsePhoneNumberFromString } from "libphonenumber-js/min";
import { log } from "@/lib/log";
import { CONFIG_KEYS, DEFAULT_CONFIG, type ConfigKey, type Config, type ConfigRow } from "./types";
import type { ConfigRepo } from "./port";

const INTEGERS = ["max_personas_reserva", "tolerancia_min", "dias_reserva_max", "minutos_anticipacion_min"] as const;
const LIMITS: Record<(typeof INTEGERS)[number], [number, number]> = {
  max_personas_reserva: [1, 100],
  tolerancia_min: [0, 240],
  dias_reserva_max: [1, 365],
  minutos_anticipacion_min: [0, 60 * 24 * 7],
};

const isKey = (c: string): c is ConfigKey => (CONFIG_KEYS as readonly string[]).includes(c);

/** Builds the Config from the sheet rows; anything missing or invalid takes the default value. */
export function buildConfig(rows: ConfigRow[]): Config {
  const config: Config = { ...DEFAULT_CONFIG, panel_emails: [], carta_emails: [] };
  for (const { clave: key, valor: value } of rows) {
    const v = value.trim();
    if (!isKey(key)) {
      log({ event: "config_unknown_key", key });
      continue;
    }
    if (v === "") continue;
    if ((INTEGERS as readonly string[]).includes(key)) {
      const k = key as (typeof INTEGERS)[number];
      const n = Number(v);
      const [min, max] = LIMITS[k];
      if (Number.isInteger(n) && n >= min && n <= max) config[k] = n;
      else log({ event: "config_invalid_value", key });
      continue;
    }
    switch (key) {
      case "whatsapp": {
        // E.164 without the "+" (what wa.me expects), with Argentina as the default country.
        const n = parsePhoneNumberFromString(v, "AR");
        if (n?.isValid()) config.whatsapp = n.number.slice(1);
        else log({ event: "config_invalid_value", key });
        break;
      }
      case "instagram": {
        // Accepts "@user", "user" or the profile URL (with or without https:// and www.).
        const user = v
          .replace(/^https?:\/\//i, "")
          .replace(/^www\./i, "")
          .replace(/^instagram\.com\//i, "")
          .replace(/^@/, "")
          .replace(/[/?#].*$/, "");
        if (/^[\w.]{1,30}$/.test(user)) config.instagram = `https://instagram.com/${user}`;
        else log({ event: "config_invalid_value", key });
        break;
      }
      case "panel_emails":
      case "carta_emails":
        // Lowercased: the panel lists are matched regardless of how the email was typed (AD-8, AD-21).
        config[key] = v.toLowerCase().split(/[\s,;]+/).filter(Boolean);
        break;
      default:
        config[key as "mail_restaurante"] = v;
    }
  }
  return config;
}

/** Config with default values even if the spreadsheet does not respond. */
export async function getConfig(repo: ConfigRepo): Promise<{ config: Config; available: boolean }> {
  const r = await repo.readConfig();
  if (!r.ok) return { config: { ...DEFAULT_CONFIG }, available: false };
  return { config: buildConfig(r.data), available: true };
}
