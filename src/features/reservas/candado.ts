// Candado único de las escrituras de Reservas y Bloqueos (AD-3), compartido por la web (servicio.ts) y el panel
// (panel.ts): `lock:<entorno>:reservas`, presupuesto de 8 s y avisos después de soltar el candado (AD-6).
import { crearAvisos, type EventoAviso, type MesaAviso } from "@/features/avisos/servicio";
import type { Mailer } from "@/features/avisos/puerto";
import type { Config } from "@/features/config/tipos";
import { log } from "@/lib/log";
import { linkCancelacion } from "./enlace";
import { mesasDe } from "./mesas";
import type { Candado, ReservasRepo } from "./puerto";
import type { Mesa, Reserva } from "./tipos";

export const TTL_CANDADO_MS = 10_000;
export const PRESUPUESTO_MS = 8_000;
/** Tope de una escritura en la planilla (el adaptador de Sheets usa este timeout para escribir). */
export const ESCRITURA_MS = 4_000;
/** Tope de la relectura de la celda `id` antes de cambiar una fila (AD-14; mismo timeout en el adaptador). */
export const RELECTURA_MS = 1_500;
/** Lo que cuesta cambiar celdas de una fila existente: relectura de la celda `id` + escritura. */
export const ACTUALIZACION_MS = RELECTURA_MS + ESCRITURA_MS;
/** Aire entre el fin de la escritura y el vencimiento del candado. */
const MARGEN_MS = 1_000;
const ESPERA_CANDADO_MS = 3_000;

export type DepsReservas = {
  repo: ReservasRepo;
  candado: Candado;
  mailer: Mailer;
  /** Prefijo del candado: producción y preview usan candados distintos (AD-12). */
  entorno: string;
  secreto: string;
  /** Dominio del sitio, para los links de los mails. */
  base: string;
  urlFotoMail: (clave: string) => string | undefined;
  /** Reloj de negocio (fecha y hora de la reserva). */
  ahora?: () => Date;
  /** Reloj del presupuesto, en ms. */
  ms?: () => number;
  presupuestoMs?: number;
  /** Timeout de una escritura (ESCRITURA_MS). */
  escrituraMs?: number;
  esperaCandadoMs?: number;
};

export const claveCandado = (entorno: string) => `lock:${entorno}:reservas`;

const dormir = (ms: number) => new Promise((r) => setTimeout(r, ms));

/** Corre `fn` con el candado tomado. `tomado: false`: no se obtuvo a tiempo. Lo suelta siempre (compare-and-delete). */
export async function conCandado<T>(deps: DepsReservas, fn: (inicio: number) => Promise<T>): Promise<{ tomado: false } | { tomado: true; valor: T }> {
  const reloj = deps.ms ?? Date.now;
  const clave = claveCandado(deps.entorno);
  const limite = reloj() + (deps.esperaCandadoMs ?? ESPERA_CANDADO_MS);
  let token: string | null = null;
  for (let intento = 0; ; intento++) {
    try {
      token = await deps.candado.tomar(clave, TTL_CANDADO_MS);
    } catch (error) {
      log({ evento: "candado_fallido", error });
      throw error;
    }
    if (token || reloj() >= limite) break;
    await dormir(Math.min(50 + intento * 25, 250));
  }
  if (!token) return { tomado: false };
  try {
    return { tomado: true, valor: await fn(reloj()) };
  } finally {
    await deps.candado.soltar(clave, token).catch((error) => log({ evento: "candado_no_soltado", error }));
  }
}

/**
 * ¿Queda tiempo para escribir sin que el candado venza a mitad de la escritura? Se escribe solo si lo que
 * pasó desde que se tomó el candado, más lo que cuestan todas las escrituras y relecturas que faltan (`costoMs`;
 * por defecto una escritura) y un margen, entra en el TTL, y si no se pasó el presupuesto de 8 s (AD-3).
 */
export function hayTiempoParaEscribir(deps: DepsReservas, inicio: number, costoMs?: number): boolean {
  const transcurrido = (deps.ms ?? Date.now)() - inicio;
  const presupuesto = deps.presupuestoMs ?? PRESUPUESTO_MS;
  const escritura = deps.escrituraMs ?? ESCRITURA_MS;
  const costo = costoMs ?? escritura;
  return transcurrido <= presupuesto && transcurrido + costo + MARGEN_MS <= TTL_CANDADO_MS;
}

const mesaDeReserva = (r: Reserva, mesas: Mesa[]) => mesas.find((m) => mesasDe(r).includes(m.id));

/** `{ compartida, foto }` del aviso, desde el mismo snapshot que usó la operación (AD-6). */
export const mesaAviso = (r: Reserva, mesas: Mesa[]): MesaAviso => ({ compartida: r.compartida, foto: r.compartida ? mesaDeReserva(r, mesas)?.foto : undefined });

/**
 * Avisa después de soltar el candado; si el mail falla, la reserva queda y se escribe `aviso_error` (AD-6), con
 * su propia lectura bajo el candado. Devuelve true si el mail salió.
 */
export async function avisarYRegistrar(deps: DepsReservas, evento: EventoAviso, reserva: Reserva, mesa: MesaAviso, config: Config): Promise<boolean> {
  const avisos = crearAvisos({
    mailer: deps.mailer,
    config,
    linkReserva: (r) => linkCancelacion(r, { secreto: deps.secreto, base: deps.base }),
    urlFotoMail: deps.urlFotoMail,
  });
  const r = await avisos.avisar(evento, reserva, mesa);
  if (r.ok) return true;
  log({ evento: "aviso_error", reservaId: reserva.id, aviso: evento });
  try {
    const escrito = await conCandado(deps, async (inicio) => {
      // La fila se ubica con una lectura de esta misma operación (AD-14).
      const lectura = await deps.repo.leerParaEscribir();
      if (!lectura.ok || !lectura.data.reservas.some((x) => x.id === reserva.id)) return lectura.ok ? { ok: false as const } : lectura;
      if (!hayTiempoParaEscribir(deps, inicio, ACTUALIZACION_MS)) return { ok: false as const };
      return deps.repo.actualizarReserva(reserva.id, { avisoError: evento, actualizadoEn: (deps.ahora ?? (() => new Date()))().toISOString() });
    });
    if (!escrito.tomado || !escrito.valor.ok) log({ evento: "aviso_error_no_escrito", reservaId: reserva.id });
  } catch (error) {
    log({ evento: "aviso_error_no_escrito", reservaId: reserva.id, error });
  }
  return false;
}
