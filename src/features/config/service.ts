import { parsePhoneNumberFromString } from "libphonenumber-js/min";
import { isMail } from "@/features/content/schema";
import { parseLocaleList, type Locale } from "@/lib/i18n";
import { log } from "@/lib/log";
import { CONFIG_KEYS, DEFAULT_CONFIG, INTEGER_KEYS, LIMITS, type ConfigKey, type Config, type ConfigRow, type IntegerKey } from "./types";
import type { ConfigRepo } from "./port";

const isKey = (c: string): c is ConfigKey => (CONFIG_KEYS as readonly string[]).includes(c);
const isInteger = (c: string): c is IntegerKey => (INTEGER_KEYS as readonly string[]).includes(c);


/** The Instagram user of "@user", "user" or the profile URL (with or without https:// and www.), or null. */
export function instagramUser(v: string): string | null {
  const user = v
    .trim()
    .replace(/^https?:\/\//i, "")
    .replace(/^www\./i, "")
    .replace(/^instagram\.com\//i, "")
    .replace(/^@/, "")
    .replace(/[/?#].*$/, "");
  return /^[\w.]{1,30}$/.test(user) ? user : null;
}

type Parsed<K extends ConfigKey> = { ok: true; value: Config[K] } | { ok: false };

/**
 * One Config value as the site uses it, or `ok: false` if it breaks the key's rule (the site then keeps the default).
 * The only rules: buildConfig reads the sheet with them and the panel's Ajustes form validates with them (AD-21).
 * Empty is not handled here (it always means "the default").
 */
export function readConfigValue<K extends ConfigKey>(key: K, raw: string): Parsed<K> {
  const v = raw.trim();
  if (isInteger(key)) {
    const n = Number(v);
    const [min, max] = LIMITS[key];
    return Number.isInteger(n) && n >= min && n <= max ? ({ ok: true, value: n } as Parsed<K>) : { ok: false };
  }
  switch (key) {
    case "whatsapp": {
      // E.164 without the "+" (what wa.me expects), with Argentina as the default country.
      const n = parsePhoneNumberFromString(v, "AR");
      return n?.isValid() ? ({ ok: true, value: n.number.slice(1) } as Parsed<K>) : { ok: false };
    }
    case "instagram": {
      const user = instagramUser(v);
      return user ? ({ ok: true, value: `https://instagram.com/${user}` } as Parsed<K>) : { ok: false };
    }
    case "mail_restaurante":
      return isMail(v) ? ({ ok: true, value: v } as Parsed<K>) : { ok: false };
    case "idiomas": {
      // Unknown codes are ignored (and logged); Spanish is always on. Never invalid: "xx" alone is just Spanish.
      const { locales, unknown } = parseLocaleList(v);
      if (unknown.length) log({ event: "config_unknown_locales", unknown });
      return { ok: true, value: locales as Config[K] };
    }
    case "panel_emails":
    case "carta_emails":
      // Lowercased: the panel lists are matched regardless of how the email was typed (AD-8, AD-21).
      return { ok: true, value: v.toLowerCase().split(/[\s,;]+/).filter(Boolean) as Config[K] };
    default:
      return { ok: true, value: v as Config[K] };
  }
}

/** Builds the Config from the sheet rows; anything missing or invalid takes the default value. */
export function buildConfig(rows: ConfigRow[]): Config {
  const config: Config = { ...DEFAULT_CONFIG, panel_emails: [], carta_emails: [], idiomas: [...DEFAULT_CONFIG.idiomas] };
  for (const { clave: key, valor: value } of rows) {
    if (!isKey(key)) {
      log({ event: "config_unknown_key", key });
      continue;
    }
    if (value.trim() === "") continue;
    const r = readConfigValue(key, value);
    if (r.ok) (config as Record<ConfigKey, unknown>)[key] = r.value;
    else log({ event: "config_invalid_value", key });
  }
  return config;
}

/**
 * What the panel writes for a value that passed readConfigValue: WhatsApp as E.164 with its "+" (structured, never a
 * formula, AD-13), Instagram as the bare user, the rest trimmed. Invalid values come back trimmed, unchanged.
 */
export function configValueToStore(key: ConfigKey, raw: string): string {
  const v = raw.trim();
  if (v === "") return "";
  if (key === "whatsapp") {
    const n = parsePhoneNumberFromString(v, "AR");
    return n?.isValid() ? n.number : v;
  }
  if (key === "instagram") return instagramUser(v) ?? v;
  if (key === "idiomas") return parseLocaleList(v).locales.join(",");
  return v;
}

/** The locales the site shows (AD-9): selector, hreflang, sitemap and JSON-LD; the others' homes answer 404. */
export const enabledLocales = (config: Pick<Config, "idiomas">): Locale[] => config.idiomas;

/** Config with default values even if the spreadsheet does not respond. */
export async function getConfig(repo: ConfigRepo): Promise<{ config: Config; available: boolean }> {
  const r = await repo.readConfig();
  if (!r.ok) return { config: { ...DEFAULT_CONFIG }, available: false };
  return { config: buildConfig(r.data), available: true };
}
