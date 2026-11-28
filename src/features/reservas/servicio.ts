// Servicio de reservas (AD-3, AD-5, AD-6, AD-15). Las únicas escrituras de este spec en Reservas:
// crearReserva, cancelarReserva y la marca de `aviso_error`. Todas bajo el candado `lock:<entorno>:reservas`,
// con lectura sin caché, presupuesto de 8 s y avisos después de soltar el candado.
import { armarConfig } from "@/features/config/servicio";
import type { Config } from "@/features/config/tipos";
import { crearAvisos, type EventoAviso, type MesaAviso } from "@/features/avisos/servicio";
import type { Mailer } from "@/features/avisos/puerto";
import { diaSemana } from "@/lib/fechas";
import { log } from "@/lib/log";
import { falla, ok, type Resultado } from "@/lib/resultado";
import { esPasada, horasDelDia, ventanaReserva, type CodigoError, type EntradaReserva, type VentanaPorPersonas } from "./contrato";
import { linkCancelacion, firmaValida } from "./enlace";
import { asignarMesa, bloqueada, mesasDe, ventanaPorPersonas } from "./mesas";
import type { Candado, LecturaCompleta, ReservasRepo } from "./puerto";
import type { Mesa, Reserva, Snapshot } from "./tipos";

export const TTL_CANDADO_MS = 10_000;
export const PRESUPUESTO_MS = 8_000;
/** Tope de una escritura en la planilla (el adaptador de Sheets usa este timeout para escribir). */
export const ESCRITURA_MS = 4_000;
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

/** Lo que el servidor sabe de una reserva creada; la acción arma el ticket sin el número de mesa. */
export type ReservaCreada = {
  reserva: Reserva;
  compartida: boolean;
  /** Clave de la foto de la mesa compartida. */
  foto?: string;
  linkCancelacion: string;
};

export type FallaReserva = { ok: false; error: CodigoError; ventana?: VentanaPorPersonas; foto?: string };

const dormir = (ms: number) => new Promise((r) => setTimeout(r, ms));

/** Corre `fn` con el candado tomado. null: no se obtuvo a tiempo. Lo suelta siempre (compare-and-delete). */
async function conCandado<T>(deps: DepsReservas, fn: (inicio: number) => Promise<T>): Promise<{ tomado: false } | { tomado: true; valor: T }> {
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
 * pasó desde que se tomó el candado, más el timeout de la escritura y un margen, entra en el TTL, y si no se
 * pasó el presupuesto de 8 s (AD-3).
 */
function hayTiempoParaEscribir(deps: DepsReservas, inicio: number): boolean {
  const transcurrido = (deps.ms ?? Date.now)() - inicio;
  const presupuesto = deps.presupuestoMs ?? PRESUPUESTO_MS;
  return transcurrido <= presupuesto && transcurrido + (deps.escrituraMs ?? ESCRITURA_MS) + MARGEN_MS <= TTL_CANDADO_MS;
}

/** Un reintento con la misma clave es el mismo pedido: mismo día, hora, personas y mail, y sigue confirmada. */
const mismoPedido = (r: Reserva, e: EntradaReserva) =>
  r.estado === "confirmada" && r.fecha === e.fecha && r.hora === e.hora && r.personas === e.personas && r.email.trim().toLowerCase() === e.email.trim().toLowerCase();

const mesaDeReserva = (r: Reserva, mesas: Mesa[]) => mesas.find((m) => mesasDe(r).includes(m.id));
const mesaAviso = (r: Reserva, mesas: Mesa[]): MesaAviso => ({ compartida: r.compartida, foto: r.compartida ? mesaDeReserva(r, mesas)?.foto : undefined });

function ventanaDe(lectura: LecturaCompleta, config: Config, ahora: Date): VentanaPorPersonas {
  const snapshot: Snapshot = { mesas: lectura.mesas, reservas: lectura.reservas, bloqueos: lectura.bloqueos };
  return ventanaPorPersonas({ horarios: lectura.horarios, config, ahora, snapshot });
}

/** Avisa después de soltar el candado; si el mail falla, la reserva queda y se escribe `aviso_error` (AD-6). */
async function avisarYRegistrar(deps: DepsReservas, evento: EventoAviso, reserva: Reserva, mesa: MesaAviso, config: Config) {
  const avisos = crearAvisos({
    mailer: deps.mailer,
    config,
    linkReserva: (r) => linkCancelacion(r, { secreto: deps.secreto, base: deps.base }),
    urlFotoMail: deps.urlFotoMail,
  });
  const r = await avisos.avisar(evento, reserva, mesa);
  if (r.ok) return;
  log({ evento: "aviso_error", reservaId: reserva.id, aviso: evento });
  try {
    const escrito = await conCandado(deps, () =>
      deps.repo.actualizarReserva(reserva.id, { avisoError: evento, actualizadoEn: (deps.ahora ?? (() => new Date()))().toISOString() }),
    );
    if (!escrito.tomado || !escrito.valor.ok) log({ evento: "aviso_error_no_escrito", reservaId: reserva.id });
  } catch (error) {
    log({ evento: "aviso_error_no_escrito", reservaId: reserva.id, error });
  }
}

/**
 * crearReserva(input) (AD-15). Dentro del candado: lectura sin caché, deduplicación por `clave`, ventana,
 * bloqueos, asignarMesa y escritura, en 8 s como máximo. El mail sale después de soltar el candado.
 */
export async function crearReserva(input: EntradaReserva, deps: DepsReservas): Promise<{ ok: true; data: ReservaCreada } | FallaReserva> {
  const ahora = (deps.ahora ?? (() => new Date()))();
  type Interno = { ok: true; data: ReservaCreada; nueva: boolean; config: Config; mesas: Mesa[] } | FallaReserva;

  let resultado: Awaited<ReturnType<typeof conCandado<Interno>>>;
  try {
    resultado = await conCandado<Interno>(deps, async (inicio) => {
      const lectura = await deps.repo.leerParaEscribir();
      if (!lectura.ok) return { ok: false, error: "servicio_no_disponible" };
      const l = lectura.data;
      const config = armarConfig(l.config);
      const creada = (reserva: Reserva, foto?: string): ReservaCreada => ({
        reserva,
        compartida: reserva.compartida,
        foto,
        linkCancelacion: linkCancelacion(reserva, { secreto: deps.secreto, base: deps.base }),
      });

      // Reintento con la misma clave: si es el mismo pedido, la reserva ya está y se devuelve el mismo ticket
      // (sin otro mail). Si los datos no coinciden, no se devuelve nada de esa reserva.
      const previa = l.reservas.find((r) => r.id === input.clave);
      if (previa) {
        if (!mismoPedido(previa, input)) return { ok: false, error: "datos_invalidos" };
        return { ok: true, data: creada(previa, mesaAviso(previa, l.mesas).foto), nueva: false, config, mesas: l.mesas };
      }

      if (input.personas > config.max_personas_reserva) return { ok: false, error: "grupo_grande" };
      const { desde, hasta } = ventanaReserva(ahora, config);
      const fueraDeVentana =
        input.fecha < desde ||
        input.fecha > hasta ||
        !horasDelDia(l.horarios, diaSemana(input.fecha)).includes(input.hora) ||
        esPasada(input.fecha, input.hora, ahora, config) ||
        bloqueada(l.bloqueos, input.fecha, input.hora);
      if (fueraDeVentana) return { ok: false, error: "fuera_de_ventana", ventana: ventanaDe(l, config, ahora) };

      const asignada = asignarMesa(input.personas, input.fecha, input.hora, "web", l);
      if (!asignada.ok) {
        if (asignada.error === "grupo_grande") return { ok: false, error: "grupo_grande" };
        return { ok: false, error: "sin_cupo", ventana: ventanaDe(l, config, ahora) };
      }
      const mesa = asignada.data;
      if (mesa.compartida && !input.acepta_compartida) return { ok: false, error: "solo_compartida", foto: mesa.foto, ventana: ventanaDe(l, config, ahora) };

      // Si la lectura tardó demasiado, el candado podría vencer durante la escritura: se aborta antes (AD-3).
      if (!hayTiempoParaEscribir(deps, inicio)) {
        log({ evento: "reserva_presupuesto_agotado", reservaId: input.clave });
        return { ok: false, error: "servicio_no_disponible" };
      }
      const momento = ahora.toISOString();
      const reserva: Reserva = {
        id: input.clave,
        fecha: input.fecha,
        hora: input.hora,
        personas: input.personas,
        nombre: input.nombre,
        telefono: input.telefono,
        email: input.email,
        idioma: input.idioma,
        nota: input.nota,
        mesaId: mesa.id,
        compartida: mesa.compartida,
        forzada: false,
        estado: "confirmada",
        origen: "web",
        creadoEn: momento,
        actualizadoEn: momento,
      };
      const escrito = await deps.repo.agregarReserva(reserva);
      if (!escrito.ok) {
        // La escritura pudo llegar a la planilla aunque la respuesta no (timeout): se relee antes de rendirse.
        const releida = await deps.repo.leerParaEscribir().catch(() => falla("servicio_no_disponible" as const));
        const guardada = releida.ok ? releida.data.reservas.find((r) => r.id === input.clave) : undefined;
        if (!guardada) return { ok: false, error: "servicio_no_disponible" };
        log({ evento: "reserva_escrita_sin_respuesta", reservaId: input.clave });
        return { ok: true, data: creada(guardada, mesa.compartida ? mesa.foto : undefined), nueva: true, config, mesas: l.mesas };
      }
      return { ok: true, data: creada(reserva, mesa.compartida ? mesa.foto : undefined), nueva: true, config, mesas: l.mesas };
    });
  } catch (error) {
    log({ evento: "reserva_fallida", reservaId: input.clave, error });
    return { ok: false, error: "servicio_no_disponible" };
  }

  if (!resultado.tomado) {
    log({ evento: "reserva_candado_ocupado", reservaId: input.clave });
    return { ok: false, error: "ocupado_reintentar" };
  }
  const r = resultado.valor;
  if (!r.ok) {
    if (r.error !== "sin_cupo" && r.error !== "solo_compartida") log({ evento: "reserva_rechazada", reservaId: input.clave, error: r.error });
    return r;
  }
  log({ evento: r.nueva ? "reserva_creada" : "reserva_repetida", reservaId: r.data.reserva.id });
  if (r.nueva) await avisarYRegistrar(deps, "confirmacion", r.data.reserva, mesaAviso(r.data.reserva, r.mesas), r.config);
  return { ok: true, data: r.data };
}

export type ErrorCancelacion = "link_invalido" | "ya_cancelada" | "pasada" | "ocupado_reintentar" | "servicio_no_disponible";

/** La reserva ya pasó: `no_vino`, o su hora es anterior a ahora. */
export const yaPaso = (r: Reserva, ahora: Date) => r.estado === "no_vino" || esPasada(r.fecha, r.hora, ahora, { minutos_anticipacion_min: 0 });

/**
 * cancelarReserva (AD-5): `confirmada → cancelada` por el cliente, con el POST de la página de la reserva.
 * Libera la mesa (una cancelada no ocupa) y manda el mail de cancelación después de soltar el candado.
 */
export async function cancelarReserva(id: string, firma: string, deps: DepsReservas): Promise<Resultado<Reserva, ErrorCancelacion>> {
  if (!firmaValida(id, firma, deps.secreto)) return falla("link_invalido");
  const ahora = (deps.ahora ?? (() => new Date()))();
  type Interno = { ok: true; data: Reserva; config: Config; mesas: Mesa[] } | { ok: false; error: ErrorCancelacion };
  let resultado: Awaited<ReturnType<typeof conCandado<Interno>>>;
  try {
    resultado = await conCandado<Interno>(deps, async (inicio) => {
      const lectura = await deps.repo.leerParaEscribir();
      if (!lectura.ok) return falla("servicio_no_disponible");
      const reserva = lectura.data.reservas.find((r) => r.id === id);
      if (!reserva) return falla("link_invalido");
      if (reserva.estado === "cancelada") return falla("ya_cancelada");
      if (yaPaso(reserva, ahora)) return falla("pasada");
      if (!hayTiempoParaEscribir(deps, inicio)) return falla("servicio_no_disponible");
      const cambios = { estado: "cancelada" as const, actualizadoEn: ahora.toISOString() };
      const escrito = await deps.repo.actualizarReserva(id, cambios);
      if (!escrito.ok) return falla("servicio_no_disponible");
      return { ok: true, data: { ...reserva, ...cambios }, config: armarConfig(lectura.data.config), mesas: lectura.data.mesas };
    });
  } catch (error) {
    log({ evento: "cancelacion_fallida", reservaId: id, error });
    return falla("servicio_no_disponible");
  }
  if (!resultado.tomado) return falla("ocupado_reintentar");
  const r = resultado.valor;
  if (!r.ok) return r;
  log({ evento: "reserva_cancelada", reservaId: id });
  await avisarYRegistrar(deps, "cancelacion", r.data, mesaAviso(r.data, r.mesas), r.config);
  return ok(r.data);
}

export type VistaReserva =
  | { estado: "invalido" }
  | { estado: "error" }
  | { estado: "vigente" | "cancelada" | "pasada"; reserva: Reserva; foto?: string };

/** La página de la reserva (GET): solo muestra, nunca cambia nada. */
export async function verReserva(id: string, firma: string, deps: Pick<DepsReservas, "repo" | "secreto" | "ahora">): Promise<VistaReserva> {
  if (!firmaValida(id, firma, deps.secreto)) return { estado: "invalido" };
  let lectura: Resultado<Snapshot, "servicio_no_disponible"> = await deps.repo.leerSnapshot().catch(() => falla("servicio_no_disponible" as const));
  if (!lectura.ok) return { estado: "error" };
  // La firma es válida pero la lectura cacheada puede ser anterior a la reserva (link abierto enseguida):
  // antes de decir "link inválido" se lee sin caché.
  if (!lectura.data.reservas.some((r) => r.id === id)) {
    lectura = await deps.repo.leerParaEscribir().catch(() => falla("servicio_no_disponible" as const));
    if (!lectura.ok) return { estado: "error" };
  }
  const reserva = lectura.data.reservas.find((r) => r.id === id);
  if (!reserva) return { estado: "invalido" };
  const ahora = (deps.ahora ?? (() => new Date()))();
  const foto = mesaAviso(reserva, lectura.data.mesas).foto;
  const estado = reserva.estado === "cancelada" ? "cancelada" : yaPaso(reserva, ahora) ? "pasada" : "vigente";
  return { estado, reserva, foto };
}
