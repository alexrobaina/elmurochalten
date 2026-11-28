// Adaptador local: los mismos puertos con datos de ejemplo, solo para desarrollo y tests (AD-1).
// Las filas tienen la forma de la planilla y pasan por los mismos parsers que el adaptador de Sheets.
// Reservas y Bloqueos viven en memoria: se escriben como filas de celdas, igual que en la planilla, y se
// pierden al reiniciar el servidor. Nunca se toca una planilla real.
import type { CartaRepo } from "@/features/carta/puerto";
import type { ConfigRepo } from "@/features/config/puerto";
import type { HorariosRepo, ReservasRepo } from "@/features/reservas/puerto";
import { ok } from "@/lib/resultado";
import {
  COLUMNA_RESERVA,
  celdaSegura,
  parsearBloqueos,
  parsearCarta,
  parsearConfig,
  parsearHorarios,
  parsearMesas,
  parsearReservas,
  parsearSecciones,
  reservaACeldas,
  type Valores,
} from "@/adapters/sheets/parsers";
import { columna, filaDeId, ordenarFila } from "@/adapters/sheets/tabla";
import planilla from "./planilla.json";

type Hoja = "Secciones" | "Carta" | "Horarios" | "Mesas" | "Config" | "Reservas" | "Bloqueos";
const hojas = planilla as unknown as Record<Hoja, Valores>;

const copiar = (v: Valores): Valores => v.map((f) => [...f]);
// En globalThis: Next puede cargar este módulo más de una vez (una por ruta o por recarga en desarrollo) y
// todas tienen que ver las mismas reservas.
const global = globalThis as typeof globalThis & { __elMuroLocal?: { Reservas: Valores; Bloqueos: Valores } };
const memoria = (global.__elMuroLocal ??= { Reservas: copiar(hojas.Reservas), Bloqueos: copiar(hojas.Bloqueos) });

/** Vuelve Reservas y Bloqueos al estado de planilla.json, o a las filas dadas (tests). */
export function reiniciarLocal(filas: { Reservas?: Valores; Bloqueos?: Valores } = {}) {
  memoria.Reservas = copiar(filas.Reservas ?? hojas.Reservas);
  memoria.Bloqueos = copiar(filas.Bloqueos ?? hojas.Bloqueos);
}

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

export const reservasRepo: ReservasRepo = {
  async leerSnapshot() {
    return ok({
      mesas: parsearMesas(hojas.Mesas).filas,
      reservas: parsearReservas(memoria.Reservas).filas,
      bloqueos: parsearBloqueos(memoria.Bloqueos).filas,
    });
  },

  async leerParaEscribir() {
    return ok({
      reservas: parsearReservas(memoria.Reservas).filas,
      bloqueos: parsearBloqueos(memoria.Bloqueos).filas,
      horarios: parsearHorarios(hojas.Horarios).filas,
      mesas: parsearMesas(hojas.Mesas).filas,
      config: parsearConfig(hojas.Config).filas,
    });
  },

  async agregarReserva(r) {
    memoria.Reservas.push(ordenarFila(memoria.Reservas[0], reservaACeldas(r)));
    return ok(null);
  },

  async actualizarReserva(id, cambios) {
    const fila = filaDeId(memoria.Reservas, id);
    if (fila === null) return { ok: false, error: "servicio_no_disponible" };
    for (const [campo, valor] of Object.entries(cambios)) {
      const col = columna(memoria.Reservas[0], COLUMNA_RESERVA[campo as keyof typeof COLUMNA_RESERVA]);
      memoria.Reservas[fila - 1][col] = celdaSegura(valor as string | undefined);
    }
    return ok(null);
  },
};
