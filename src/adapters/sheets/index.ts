// Adaptador de Google Sheets: implementa los puertos de carta, config y horarios.
import type { CartaRepo } from "@/features/carta/puerto";
import type { ConfigRepo } from "@/features/config/puerto";
import type { HorariosRepo } from "@/features/reservas/puerto";
import { falla, ok } from "@/lib/resultado";
import { leerHojasPublicas, type HojasPublicas } from "./lectura";
import { parsearCarta, parsearConfig, parsearHorarios, parsearSecciones } from "./parsers";
import { conRespaldo } from "./respaldo";

const hojas = () => conRespaldo<HojasPublicas>(leerHojasPublicas, "hojas-publicas");
const noDisponible = falla("servicio_no_disponible" as const);

export const cartaRepo: CartaRepo = {
  async leerCarta() {
    const h = await hojas();
    if (!h) return noDisponible;
    return ok({ secciones: parsearSecciones(h.Secciones).filas, platos: parsearCarta(h.Carta).filas });
  },
};

export const configRepo: ConfigRepo = {
  async leerConfig() {
    const h = await hojas();
    return h ? ok(parsearConfig(h.Config).filas) : noDisponible;
  },
};

export const horariosRepo: HorariosRepo = {
  async leerHorarios() {
    const h = await hojas();
    return h ? ok(parsearHorarios(h.Horarios).filas) : noDisponible;
  },
};
