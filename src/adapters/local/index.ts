// Adaptador local: los mismos puertos con datos de ejemplo, solo para desarrollo y tests (AD-1).
// Las filas tienen la forma de la planilla y pasan por los mismos parsers que el adaptador de Sheets.
// Reservas y Bloqueos viven en memoria: se escriben como filas de celdas, igual que en la planilla, y se
// pierden al reiniciar el servidor. Nunca se toca una planilla real.
import type { CartaRepo } from "@/features/carta/puerto";
import type { ConfigRepo } from "@/features/config/puerto";
import type { HorariosRepo, ReservasRepo } from "@/features/reservas/puerto";
import { falla, ok } from "@/lib/resultado";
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
} from "@/adapters/sheets/parsers";
import { columna, filaDeId, ordenarFila } from "@/adapters/sheets/tabla";
import planilla from "./planilla.json";
import { ejemplosPanel } from "./ejemplos";

type Hoja = "Secciones" | "Carta" | "Horarios" | "Mesas" | "Config" | "Reservas" | "Bloqueos";
const hojas = planilla as unknown as Record<Hoja, Valores>;

const copiar = (v: Valores): Valores => v.map((f) => [...f]);
// En globalThis: Next puede cargar este módulo más de una vez (una por ruta o por recarga en desarrollo) y
// todas tienen que ver las mismas reservas.
const global = globalThis as typeof globalThis & { __elMuroLocal?: { Reservas: Valores; Bloqueos: Valores } };
// Fuera de los tests se siembran reservas y bloqueos de ejemplo relativos a hoy, para recorrer el panel
// (src/adapters/local/ejemplos.ts). Los tests arrancan con las hojas vacías de planilla.json.
const memoria = (global.__elMuroLocal ??= process.env.VITEST
  ? { Reservas: copiar(hojas.Reservas), Bloqueos: copiar(hojas.Bloqueos) }
  : ejemplosPanel(hojas.Reservas[0], hojas.Bloqueos[0], new Date()));
const noDisponible = falla("servicio_no_disponible" as const);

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

const problemasPublicos = () =>
  [parsearSecciones(hojas.Secciones), parsearCarta(hojas.Carta), parsearHorarios(hojas.Horarios), parsearConfig(hojas.Config), parsearMesas(hojas.Mesas)].flatMap(
    (l) => l.problemas,
  );

export const reservasRepo: ReservasRepo = {
  async leerSnapshot() {
    const reservas = parsearReservas(memoria.Reservas);
    const bloqueos = parsearBloqueos(memoria.Bloqueos);
    return ok({
      mesas: parsearMesas(hojas.Mesas).filas,
      reservas: reservas.filas,
      bloqueos: bloqueos.filas,
      problemas: [...problemasPublicos(), ...reservas.problemas, ...bloqueos.problemas],
    });
  },

  async leerParaEscribir() {
    const reservas = parsearReservas(memoria.Reservas);
    const bloqueos = parsearBloqueos(memoria.Bloqueos);
    return ok({
      reservas: reservas.filas,
      bloqueos: bloqueos.filas,
      horarios: parsearHorarios(hojas.Horarios).filas,
      mesas: parsearMesas(hojas.Mesas).filas,
      config: parsearConfig(hojas.Config).filas,
      problemas: [...problemasPublicos(), ...reservas.problemas, ...bloqueos.problemas],
    });
  },

  async agregarReserva(r) {
    memoria.Reservas.push(ordenarFila(memoria.Reservas[0], reservaACeldas(r)));
    return ok(null);
  },

  async actualizarReserva(id, cambios) {
    const fila = filaDeId(memoria.Reservas, id);
    if (fila === null) return noDisponible;
    for (const [nombre, valor] of Object.entries(cambiosACeldas(cambios))) {
      const col = columna(memoria.Reservas[0], nombre);
      if (col < 0) return noDisponible;
      memoria.Reservas[fila - 1][col] = valor;
    }
    return ok(null);
  },

  agregarBloqueo(b) {
    return this.escribirBloqueos({ agregar: [b] });
  },

  actualizarBloqueo(id, { estado }) {
    return estado === "anulado" ? this.escribirBloqueos({ anular: [id] }) : Promise.resolve(noDisponible);
  },

  async escribirBloqueos({ agregar = [], anular = [] }) {
    const encabezado = memoria.Bloqueos[0];
    const filas = anular.map((id) => filaDeId(memoria.Bloqueos, id));
    if (filas.some((f) => f === null)) return noDisponible;
    // Todo o nada, como el batchUpdate de Sheets.
    const colEstado = columna(encabezado, "estado");
    for (const f of filas) memoria.Bloqueos[(f as number) - 1][colEstado] = "anulado";
    for (const b of agregar) memoria.Bloqueos.push(ordenarFila(encabezado, bloqueoACeldas(b)));
    return ok(null);
  },
};
