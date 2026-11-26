// Datos de una página del sitio, armados desde los servicios.
import { armarCarta, platoDestacado } from "@/features/carta/servicio";
import type { PlatoVista, SeccionVista } from "@/features/carta/tipos";
import { getConfig } from "@/features/config/servicio";
import type { Config } from "@/features/config/tipos";
import type { Horario } from "@/features/reservas/contrato";
import { getRepos } from "./container";
import type { Idioma } from "./i18n";

export type DatosSitio = {
  /** null: la planilla no respondió y no hay caché previa (la página sale sin carta y con aviso). */
  carta: SeccionVista[] | null;
  destacado: (PlatoVista & { descripcion?: string }) | null;
  config: Config;
  horarios: Horario[];
  /** false: sin Horarios ni Config, el widget ofrece directamente WhatsApp. */
  reservasDisponibles: boolean;
};

export async function cargarSitio(idioma: Idioma): Promise<DatosSitio> {
  const repos = await getRepos();
  const [carta, { config, disponible }, horarios] = await Promise.all([
    repos.carta.leerCarta(),
    getConfig(repos.config),
    repos.horarios.leerHorarios(),
  ]);
  return {
    carta: carta.ok ? armarCarta(carta.data, idioma) : null,
    destacado: carta.ok ? platoDestacado(carta.data, config.plato_destacado, idioma) : null,
    config,
    horarios: horarios.ok ? horarios.data : [],
    reservasDisponibles: disponible && horarios.ok,
  };
}
