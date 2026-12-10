// Data for a site page, built from the services.
import { notFound } from "next/navigation";
import { buildMenu, featuredDish } from "@/features/menu/service";
import type { DishView, MenuSectionView } from "@/features/menu/types";
import { enabledLocales, getConfig } from "@/features/config/service";
import type { Config } from "@/features/config/types";
import type { AvailabilityByPartySize } from "@/features/bookings/contract";
import type { TextOverrides } from "@/content/dictionaries";
import { textOverrides } from "@/features/texts/service";
import { getRepos, type Repos } from "./container";
import { log } from "./log";
import { LOCALES, type Locale } from "./i18n";
import { loadAvailability } from "./availability";

export type SiteData = {
  /** null: the spreadsheet didn't respond and there's no previous cache (the page renders without the menu and with a notice). */
  menu: MenuSectionView[] | null;
  featured: (DishView & { description?: string }) | null;
  config: Config;
  /** queryAvailability from 1 to max_personas_reserva; null without spreadsheet or services. */
  availability: AvailabilityByPartySize | null;
  /** false: without Horarios, Mesas, Reservas or Config, the widget offers WhatsApp directly. */
  bookingsEnabled: boolean;
  /** Texts saved from the panel (Textos tab, AD-21). Empty: the tab is empty, missing or down, and the code texts show. */
  texts: TextOverrides;
  /** The site's enabled languages (Config `idiomas`, AD-9): the switcher, hreflang and JSON-LD. Spanish first. */
  locales: Locale[];
};

/** The Textos overrides. Never throws: whatever happens, the site falls back to the code texts. */
async function loadTexts(repos: Repos): Promise<TextOverrides> {
  try {
    const r = await repos.texts.readTexts();
    return r.ok ? textOverrides(r.data) : {};
  } catch (error) {
    log({ event: "site_texts_failed", error });
    return {};
  }
}

/**
 * A locale's home page data. A language the owner switched off (AD-9) has no home: notFound() (404). Spanish is always on.
 * If Config can't be read, the page is served whatever its language (the switch can't be known).
 * Its booking pages keep working: bookings made in that language still get their mails and links.
 */
export async function loadSite(locale: Locale): Promise<SiteData> {
  const repos = await getRepos();
  const [menu, { config, available }, availability, texts] = await Promise.all([
    repos.menu.readMenu(),
    getConfig(repos.config),
    loadAvailability(),
    loadTexts(repos),
  ]);
  // Without Config the switch is unknown: the page is served (never a 404 that could be cached for a language that is on).
  const known = enabledLocales(config);
  const locales = available ? known : LOCALES.filter((l) => l === locale || known.includes(l));
  if (!locales.includes(locale)) notFound();
  return {
    menu: menu.ok ? buildMenu(menu.data, locale, locales) : null,
    featured: menu.ok ? featuredDish(menu.data, config.plato_destacado, locale, locales) : null,
    config,
    availability,
    bookingsEnabled: available && availability !== null,
    texts,
    locales,
  };
}
