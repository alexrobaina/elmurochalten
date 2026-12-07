// Data for a site page, built from the services.
import { buildMenu, featuredDish } from "@/features/menu/service";
import type { DishView, MenuSectionView } from "@/features/menu/types";
import { getConfig } from "@/features/config/service";
import type { Config } from "@/features/config/types";
import type { AvailabilityByPartySize } from "@/features/bookings/contract";
import { getRepos } from "./container";
import type { Locale } from "./i18n";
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
};

export async function loadSite(locale: Locale): Promise<SiteData> {
  const repos = await getRepos();
  const [menu, { config, available }, availability] = await Promise.all([repos.menu.readMenu(), getConfig(repos.config), loadAvailability()]);
  return {
    menu: menu.ok ? buildMenu(menu.data, locale) : null,
    featured: menu.ok ? featuredDish(menu.data, config.plato_destacado, locale) : null,
    config,
    availability,
    bookingsEnabled: available && availability !== null,
  };
}
