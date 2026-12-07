// Datos de una página del sitio, armados desde los servicios.
import { armarCarta, platoDestacado } from "@/features/menu/service";
import type { PlatoVista, SeccionVista } from "@/features/menu/types";
import { getConfig } from "@/features/config/service";
import type { Config } from "@/features/config/types";
import type { VentanaPorPersonas } from "@/features/bookings/contract";
import { getRepos } from "./container";
import type { Idioma } from "./i18n";
import { cargarVentana } from "./availability";

export type DatosSitio = {
  /** null: la planilla no respondió y no hay caché previa (la página sale sin carta y con aviso). */
  carta: SeccionVista[] | null;
  destacado: (PlatoVista & { descripcion?: string }) | null;
  config: Config;
  /** consultarVentana de 1 a max_personas_reserva; null sin planilla o sin servicios. */
  ventana: VentanaPorPersonas | null;
  /** false: sin Horarios, Mesas, Reservas o Config, el widget ofrece directamente WhatsApp. */
  reservasDisponibles: boolean;
};

export async function cargarSitio(idioma: Idioma): Promise<DatosSitio> {
  const repos = await getRepos();
  const [carta, { config, disponible }, ventana] = await Promise.all([repos.carta.leerCarta(), getConfig(repos.config), cargarVentana()]);
  return {
    carta: carta.ok ? armarCarta(carta.data, idioma) : null,
    destacado: carta.ok ? platoDestacado(carta.data, config.plato_destacado, idioma) : null,
    config,
    ventana,
    reservasDisponibles: disponible && ventana !== null,
  };
}
