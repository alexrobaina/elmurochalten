// Adaptador de Google Sheets: implementa los puertos de carta, config, horarios y reservas.
import type { CartaRepo } from "@/features/carta/puerto";
import type { ConfigRepo } from "@/features/config/puerto";
import type { HorariosRepo, ReservasRepo } from "@/features/reservas/puerto";
import { log } from "@/lib/log";
import { falla, ok } from "@/lib/resultado";
import { agregarFila, agregarYCambiar, batchGet, escribirCeldas, letra, releerCeldas, sheetIds } from "./cliente";
import { HOJAS_ESCRITURA, leerHojasPublicas, leerHojasReservas, type HojasPublicas, type HojasReservas } from "./lectura";
import {
  bloqueoACeldas,
  cambiosACeldas,
  parsearBloqueos,
  parsearCarta,
  parsearConfig,
  parsearHorarios,
  parsearMesas,
  parsearReservas,
  parsearSecciones,
  reservaACeldas,
  type Valores,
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

/**
 * Reservas y Bloqueos de la última lectura sin caché: la de la misma operación, bajo el candado (AD-3). Las
 * escrituras ubican la fila por `id` con esta lectura y releen solo la celda `id` antes de escribir (AD-14), así
 * la relectura es una llamada corta que entra en el presupuesto del candado. Solo para usar bajo el candado:
 * el candado es único, así que nunca hay dos operaciones usándola a la vez.
 */
let ultima: { Reservas: Valores; Bloqueos: Valores } | null = null;

async function valoresDe(hoja: "Reservas" | "Bloqueos"): Promise<Valores> {
  return ultima?.[hoja] ?? (await batchGet([hoja]))[hoja];
}

/** Fila (1 = encabezado) del id según la última lectura, confirmada releyendo su celda `id`. null: no está o se movió. */
async function filaConfirmada(hoja: "Reservas" | "Bloqueos", valores: Valores, id: string): Promise<number | null> {
  const fila = filaDeId(valores, id);
  if (fila === null) return null;
  const colId = columna(valores[0] ?? [], "id");
  const [actual] = await releerCeldas(hoja, [`${letra(colId + 1)}${fila}`]);
  return actual === id ? fila : null;
}

export const reservasRepo: ReservasRepo = {
  async leerSnapshot() {
    try {
      const [p, r] = await Promise.all([hojas(), hojasReservas()]);
      if (!p || !r) return noDisponible;
      const lecturas = {
        secciones: parsearSecciones(p.Secciones),
        carta: parsearCarta(p.Carta),
        horarios: parsearHorarios(p.Horarios),
        config: parsearConfig(p.Config),
        mesas: parsearMesas(p.Mesas),
        reservas: parsearReservas(r.Reservas),
        bloqueos: parsearBloqueos(r.Bloqueos),
      };
      return ok({
        mesas: lecturas.mesas.filas,
        reservas: lecturas.reservas.filas,
        bloqueos: lecturas.bloqueos.filas,
        problemas: Object.values(lecturas).flatMap((l) => l.problemas),
      });
    } catch (error) {
      log({ evento: "sheets_lectura_fallida", error });
      return noDisponible;
    }
  },

  async leerParaEscribir() {
    try {
      // El sheetId de Bloqueos (para escribirBloqueos) se pide una vez por proceso, junto con la lectura.
      const [h] = await Promise.all([batchGet(HOJAS_ESCRITURA), sheetIds().catch(() => null)]);
      ultima = { Reservas: h.Reservas, Bloqueos: h.Bloqueos };
      const l = {
        reservas: parsearReservas(h.Reservas),
        bloqueos: parsearBloqueos(h.Bloqueos),
        horarios: parsearHorarios(h.Horarios),
        mesas: parsearMesas(h.Mesas),
        config: parsearConfig(h.Config),
      };
      return ok({
        reservas: l.reservas.filas,
        bloqueos: l.bloqueos.filas,
        horarios: l.horarios.filas,
        mesas: l.mesas.filas,
        config: l.config.filas,
        problemas: Object.values(l).flatMap((x) => x.problemas),
      });
    } catch (error) {
      ultima = null;
      log({ evento: "sheets_lectura_fallida", error });
      return noDisponible;
    }
  },

  async agregarReserva(r) {
    try {
      const encabezado = (await valoresDe("Reservas"))[0] ?? [];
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
      const valores = await valoresDe("Reservas");
      const encabezado = valores[0] ?? [];
      const celdas = Object.entries(cambiosACeldas(cambios)).map(([nombre, valor]) => {
        const col = columna(encabezado, nombre);
        if (col < 0) throw new Error(`falta la columna ${nombre}`);
        return { col, valor };
      });
      if (!celdas.length) return ok(null);
      // La fila se ubica por id y la columna por encabezado; antes de escribir se relee la celda id (AD-14).
      const fila = await filaConfirmada("Reservas", valores, id);
      if (fila === null) {
        log({ evento: "sheets_fila_no_encontrada", reservaId: id });
        return noDisponible;
      }
      await escribirCeldas("Reservas", celdas.map((c) => ({ a1: `${letra(c.col + 1)}${fila}`, valor: c.valor })));
      return ok(null);
    } catch (error) {
      log({ evento: "sheets_escritura_fallida", reservaId: id, error });
      return noDisponible;
    }
  },

  agregarBloqueo(b) {
    return this.escribirBloqueos({ agregar: [b] });
  },

  actualizarBloqueo(id, { estado }) {
    return estado === "anulado" ? this.escribirBloqueos({ anular: [id] }) : Promise.resolve(noDisponible);
  },

  async escribirBloqueos({ agregar = [], anular = [] }) {
    try {
      const valores = await valoresDe("Bloqueos");
      const encabezado = valores[0] ?? [];
      const faltan = columnasFaltantes("Bloqueos", encabezado);
      if (faltan.length) {
        log({ evento: "sheets_bloqueos_sin_migrar", faltan });
        return noDisponible;
      }
      const colEstado = columna(encabezado, "estado");
      const colId = columna(encabezado, "id");
      const filas = anular.map((id) => filaDeId(valores, id));
      if (filas.some((f) => f === null)) return noDisponible;
      // Una sola relectura para todas las celdas id (AD-14) y una sola escritura para todo (AD-19).
      const actuales = await releerCeldas("Bloqueos", filas.map((f) => `${letra(colId + 1)}${f}`));
      if (actuales.some((v, i) => v !== anular[i])) {
        log({ evento: "sheets_fila_no_encontrada", hoja: "Bloqueos" });
        return noDisponible;
      }
      await agregarYCambiar(
        "Bloqueos",
        agregar.map((b) => ordenarFila(encabezado, bloqueoACeldas(b))),
        filas.map((f) => ({ fila: (f as number) - 1, columna: colEstado, valor: "anulado" })),
      );
      return ok(null);
    } catch (error) {
      log({ evento: "sheets_escritura_fallida", hoja: "Bloqueos", error });
      return noDisponible;
    }
  },
};
