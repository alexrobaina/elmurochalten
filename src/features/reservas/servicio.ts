// Servicio de reservas (AD-3, AD-5, AD-6, AD-15). Las escrituras de la web en Reservas: crearReserva,
// cancelarReserva y la marca de `aviso_error`. Todas bajo el candado `lock:<entorno>:reservas` (candado.ts),
// con lectura sin caché, presupuesto de 8 s y avisos después de soltar el candado. Las del panel, en panel.ts.
import { armarConfig } from "@/features/config/servicio";
import type { Config } from "@/features/config/tipos";
import { diaSemana } from "@/lib/fechas";
import { log } from "@/lib/log";
import { falla, ok, type Resultado } from "@/lib/resultado";
import { esPasada, horasDelDia, ventanaReserva, type CodigoError, type EntradaReserva, type VentanaPorPersonas } from "./contrato";
import { ACTUALIZACION_MS, avisarYRegistrar, conCandado, hayTiempoParaEscribir, mesaAviso, type DepsReservas } from "./candado";
import { linkCancelacion, firmaValida } from "./enlace";
import { asignarMesa, bloqueada, ventanaPorPersonas } from "./mesas";
import type { LecturaCompleta } from "./puerto";
import type { Mesa, Reserva, Snapshot } from "./tipos";

export { claveCandado, ESCRITURA_MS, PRESUPUESTO_MS, TTL_CANDADO_MS, type DepsReservas } from "./candado";

/** Lo que el servidor sabe de una reserva creada; la acción arma el ticket sin el número de mesa. */
export type ReservaCreada = {
  reserva: Reserva;
  compartida: boolean;
  /** Clave de la foto de la mesa compartida. */
  foto?: string;
  linkCancelacion: string;
};

export type FallaReserva = { ok: false; error: CodigoError; ventana?: VentanaPorPersonas; foto?: string };

/** Un reintento con la misma clave es el mismo pedido: mismo día, hora, personas y mail, y sigue confirmada. */
const mismoPedido = (r: Reserva, e: EntradaReserva) =>
  r.estado === "confirmada" && r.fecha === e.fecha && r.hora === e.hora && r.personas === e.personas && r.email.trim().toLowerCase() === e.email.trim().toLowerCase();

function ventanaDe(lectura: LecturaCompleta, config: Config, ahora: Date): VentanaPorPersonas {
  const snapshot: Snapshot = { mesas: lectura.mesas, reservas: lectura.reservas, bloqueos: lectura.bloqueos };
  return ventanaPorPersonas({ horarios: lectura.horarios, config, ahora, snapshot });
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
      if (!hayTiempoParaEscribir(deps, inicio, ACTUALIZACION_MS)) return falla("servicio_no_disponible");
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
