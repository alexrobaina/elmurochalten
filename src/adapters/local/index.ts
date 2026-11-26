// Adaptador local: los mismos puertos con datos de ejemplo, solo para desarrollo y tests (AD-1).
// Las filas tienen la forma de la planilla y pasan por los mismos parsers que el adaptador de Sheets.
import type { CartaRepo } from "@/features/carta/puerto";
import type { ConfigRepo } from "@/features/config/puerto";
import type { HorariosRepo } from "@/features/reservas/puerto";
import { ok } from "@/lib/resultado";
import { parsearCarta, parsearConfig, parsearHorarios, parsearSecciones, type Valores } from "@/adapters/sheets/parsers";
import planilla from "./planilla.json";

const hojas = planilla as unknown as Record<"Secciones" | "Carta" | "Horarios" | "Config", Valores>;

export const cartaRepo: CartaRepo = {
  async leerCarta() {
    return ok({ secciones: parsearSecciones(hojas.Secciones).filas, platos: parsearCarta(hojas.Carta).filas });
  },
};

export const configRepo: ConfigRepo = {
  async leerConfig() {
    return ok(parsearConfig(hojas.Config).filas);
  },
};

export const horariosRepo: HorariosRepo = {
  async leerHorarios() {
    return ok(parsearHorarios(hojas.Horarios).filas);
  },
};
