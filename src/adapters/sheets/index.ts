// Adaptador de Google Sheets: implementa los puertos de carta, config, horarios y reservas.
import type { CartaRepo } from "@/features/carta/puerto";
import type { ConfigRepo } from "@/features/config/puerto";
import type { HorariosRepo, ReservasRepo } from "@/features/reservas/puerto";
import { log } from "@/lib/log";
import { falla, ok } from "@/lib/resultado";
import { agregarFila, batchGet, escribirCeldas, letra } from "./cliente";
import { HOJAS_ESCRITURA, leerHojasPublicas, leerHojasReservas, type HojasPublicas, type HojasReservas } from "./lectura";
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
} from "./parsers";
import { conRespaldo } from "./respaldo";
import { columna, columnasFaltantes, filaDeId, ordenarFila } from "./tabla";

const hojas = () => conRespaldo<HojasPublicas>(leerHojasPublicas, "hojas-publicas");
const hojasReservas = () => conRespaldo<HojasReservas>(leerHojasReservas, "hojas-reservas");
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

/** Encabezado de Reservas de la última lectura sin caché (la de la misma operación, bajo el candado). */
let encabezadoReservas: unknown[] | null = null;

export const reservasRepo: ReservasRepo = {
  async leerSnapshot() {
    try {
      const [p, r] = await Promise.all([hojas(), hojasReservas()]);
      if (!p || !r) return noDisponible;
      return ok({ mesas: parsearMesas(p.Mesas).filas, reservas: parsearReservas(r.Reservas).filas, bloqueos: parsearBloqueos(r.Bloqueos).filas });
    } catch (error) {
      log({ evento: "sheets_lectura_fallida", error });
      return noDisponible;
    }
  },

  async leerParaEscribir() {
    try {
      const h = await batchGet(HOJAS_ESCRITURA);
      encabezadoReservas = h.Reservas[0] ?? null;
      return ok({
        reservas: parsearReservas(h.Reservas).filas,
        bloqueos: parsearBloqueos(h.Bloqueos).filas,
        horarios: parsearHorarios(h.Horarios).filas,
        mesas: parsearMesas(h.Mesas).filas,
        config: parsearConfig(h.Config).filas,
      });
    } catch (error) {
      log({ evento: "sheets_lectura_fallida", error });
      return noDisponible;
    }
  },

  async agregarReserva(r) {
    try {
      const encabezado = encabezadoReservas ?? (await batchGet(["Reservas"])).Reservas[0] ?? [];
      const faltan = columnasFaltantes("Reservas", encabezado);
      if (faltan.length) {
        log({ evento: "sheets_reservas_sin_migrar", faltan });
        return noDisponible;
      }
      await agregarFila("Reservas", ordenarFila(encabezado, reservaACeldas(r)));
      return ok(null);
    } catch (error) {
      log({ evento: "sheets_escritura_fallida", reservaId: r.id, error });
      return noDisponible;
    }
  },

  async actualizarReserva(id, cambios) {
    try {
      // Se relee la hoja justo antes de escribir: la fila se ubica por id y la columna por encabezado (AD-14).
      const valores = (await batchGet(["Reservas"])).Reservas;
      const encabezado = valores[0] ?? [];
      const fila = filaDeId(valores, id);
      if (fila === null) {
        log({ evento: "sheets_fila_no_encontrada", reservaId: id });
        return noDisponible;
      }
      const celdas = Object.entries(cambios).map(([campo, valor]) => {
        const col = columna(encabezado, COLUMNA_RESERVA[campo as keyof typeof COLUMNA_RESERVA]);
        if (col < 0) throw new Error(`falta la columna de ${campo}`);
        return { a1: `${letra(col + 1)}${fila}`, valor: celdaSegura(valor as string | undefined) };
      });
      if (celdas.length) await escribirCeldas("Reservas", celdas);
      return ok(null);
    } catch (error) {
      log({ evento: "sheets_escritura_fallida", reservaId: id, error });
      return noDisponible;
    }
  },
};
