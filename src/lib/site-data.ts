// Datos de una página del sitio, armados desde los servicios.
import { buildMenu, featuredDish } from "@/features/menu/service";
import type { DishView, MenuSectionView } from "@/features/menu/types";
import { getConfig } from "@/features/config/service";
import type { Config } from "@/features/config/types";
import type { AvailabilityByPartySize } from "@/features/bookings/contract";
import { getRepos } from "./container";
import type { Locale } from "./i18n";
import { loadAvailability } from "./availability";

export type SiteData = {
  /** null: la planilla no respondió y no hay caché previa (la página sale sin carta y con aviso). */
  menu: MenuSectionView[] | null;
  featured: (DishView & { description?: string }) | null;
  config: Config;
  /** queryAvailability de 1 a max_personas_reserva; null sin planilla o sin servicios. */
  availability: AvailabilityByPartySize | null;
  /** false: sin Horarios, Mesas, Reservas o Config, el widget ofrece directamente WhatsApp. */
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
