// Escrituras del panel del equipo en Reservas y Bloqueos (AD-3, AD-5, AD-19, AD-20). Todas toman el mismo candado
// que la web (candado.ts), leen sin caché, validan con las mismas funciones de cupo (mesas.ts, AD-4), escriben
// solo las celdas que cambian (AD-14) y mandan los avisos después de soltar el candado (AD-6).
import { ulid } from "ulid";
import { armarConfig } from "@/features/config/servicio";
import type { Config } from "@/features/config/tipos";
import { diaSemana, esFecha, esHora, fechaEnChalten, sumarDias } from "@/lib/fechas";
import type { Idioma } from "@/lib/i18n";
import { log } from "@/lib/log";
import { falla } from "@/lib/resultado";
import { error, esDeServicio, resolverMesa, type EleccionMesa, type FallaPanel, type ResultadoPanel } from "./eleccion";
import { ACTUALIZACION_MS, ESCRITURA_MS, avisarYRegistrar, conCandado, hayTiempoParaEscribir, mesaAviso, type DepsReservas } from "./candado";
import { esPasada, horasDelDia } from "./contrato";
import { bloqueoCubre, mesasDe } from "./mesas";
import type { CambiosReserva, LecturaCompleta } from "./puerto";
import { conflictoDe } from "./tablero";
import type { Bloqueo, Mesa, Reserva, Snapshot } from "./tipos";

export { CODIGOS_PANEL, esDeServicio, resolverMesa, type CodigoPanel, type DetallePanel, type EleccionMesa, type FallaPanel, type ResultadoPanel } from "./eleccion";

/** Alta desde el panel: origen panel, sin anticipación, `fecha ≥ hoy`, hora de Horarios. */
export type EntradaPanel = {
  /** ULID del formulario: es el `id` y se deduplica bajo el candado, como la web. */
  clave: string;
  fecha: string;
  hora: string;
  personas: number;
  nombre: string;
  telefono: string;
  email: string;
  idioma: Idioma;
  nota?: string;
} & EleccionMesa;

/** Lo que cambia `modificarReserva` (AD-20): nunca idioma, estado ni marcas de servicio. */
export type CambiosPanel = Partial<Pick<Reserva, "fecha" | "hora" | "personas" | "nombre" | "telefono" | "email" | "nota">> & EleccionMesa;

export type BloqueoNuevo = { desde: string; hasta: string; horaDesde?: string; horaHasta?: string; motivo?: string };

/** Resultado de una operación sobre una reserva. `mailEnviado` null: esa operación no manda mail. */
export type ReservaPanel = { reserva: Reserva; mesaAnterior: string; mesaCambio: boolean; mailEnviado: boolean | null; conflicto: boolean };

const reloj = (deps: DepsReservas) => (deps.ahora ?? (() => new Date()))();

const sinReserva = (l: Snapshot, id: string): Snapshot => ({ mesas: l.mesas, bloqueos: l.bloqueos, reservas: l.reservas.filter((r) => r.id !== id) });

type Interno<T> = { ok: true; data: T; aviso?: { evento: "confirmacion" | "modificacion" | "cancelacion"; reserva: Reserva }; config: Config; mesas: Mesa[] } | FallaPanel;

/**
 * Corre una operación bajo el candado con su lectura sin caché. Candado ocupado: `ocupado_reintentar`. Planilla
 * caída o excepción: `servicio_no_disponible`. El aviso, si lo hay, sale después de soltar el candado.
 */
async function operar<T extends object>(
  deps: DepsReservas,
  evento: string,
  fn: (l: LecturaCompleta, inicio: number) => Promise<Interno<T>>,
): Promise<ResultadoPanel<T & { mailEnviado: boolean | null }>> {
  let r: Awaited<ReturnType<typeof conCandado<Interno<T>>>>;
  try {
    r = await conCandado<Interno<T>>(deps, async (inicio) => {
      const lectura = await deps.repo.leerParaEscribir();
      if (!lectura.ok) return error("servicio_no_disponible");
      return fn(lectura.data, inicio);
    });
  } catch (e) {
    log({ evento: `${evento}_fallido`, error: e });
    return error("servicio_no_disponible");
  }
  if (!r.tomado) return error("ocupado_reintentar");
  const v = r.valor;
  if (!v.ok) {
    if (v.error === "servicio_no_disponible") log({ evento: `${evento}_fallido` });
    return v;
  }
  log({ evento, reservaId: (v.data as { reserva?: Reserva }).reserva?.id });
  let mailEnviado: boolean | null = null;
  if (v.aviso) mailEnviado = await avisarYRegistrar(deps, v.aviso.evento, v.aviso.reserva, mesaAviso(v.aviso.reserva, v.mesas), v.config);
  return { ok: true, data: { ...v.data, mailEnviado } };
}

/** Solo las celdas que cambian (AD-14). */
function diferencias(antes: Reserva, despues: Reserva): CambiosReserva {
  const campos = ["fecha", "hora", "personas", "nombre", "telefono", "email", "nota", "mesaId", "compartida", "forzada", "llegoEn", "liberadaEn", "recordatorioEnviado", "estado", "avisoError"] as const;
  const cambios: Record<string, unknown> = {};
  for (const c of campos) if ((antes[c] ?? "") !== (despues[c] ?? "")) cambios[c] = despues[c] ?? "";
  return cambios as CambiosReserva;
}

/**
 * Escribe la reserva cambiada (solo lo que cambió, más `actualizado_en`) si entra en el presupuesto del candado:
 * relectura de la celda id + escritura (AD-3).
 */
async function guardar(deps: DepsReservas, inicio: number, antes: Reserva, despues: Reserva): Promise<FallaPanel | null> {
  const cambios = diferencias(antes, despues);
  if (!Object.keys(cambios).length) return null;
  if (!hayTiempoParaEscribir(deps, inicio, ACTUALIZACION_MS)) {
    log({ evento: "panel_presupuesto_agotado", reservaId: antes.id });
    return error("servicio_no_disponible");
  }
  const escrito = await deps.repo.actualizarReserva(antes.id, { ...cambios, actualizadoEn: despues.actualizadoEn });
  return escrito.ok ? null : error("servicio_no_disponible");
}

const mismoPedidoPanel = (r: Reserva, e: EntradaPanel) =>
  r.origen === "panel" && r.fecha === e.fecha && r.hora === e.hora && r.personas === e.personas && r.email.trim().toLowerCase() === e.email.trim().toLowerCase();

/** Datos de la hora y la fecha de una reserva del panel: `fecha ≥ hoy` y una hora de Horarios de ese día. */
function validarFechaHora(l: LecturaCompleta, fecha: string, hora: string, ahora: Date): FallaPanel | null {
  const campos = [];
  if (!esFecha(fecha) || fecha < fechaEnChalten(ahora)) campos.push("fecha");
  else if (!esHora(hora) || !horasDelDia(l.horarios, diaSemana(fecha)).includes(hora)) campos.push("hora");
  return campos.length ? error("datos_invalidos", { campos }) : null;
}

/**
 * crearReservaPanel: reserva que llegó por teléfono o WhatsApp. Sin anticipación ni tope de personas; la mesa la
 * propone `asignarMesa` (canal panel) o la elige el equipo, con forzar. Siempre manda el mail de confirmación.
 */
export async function crearReservaPanel(input: EntradaPanel, deps: DepsReservas): Promise<ResultadoPanel<ReservaPanel & { nueva: boolean }>> {
  const ahora = reloj(deps);
  return operar(deps, "panel_reserva_creada", async (l, inicio) => {
    const config = armarConfig(l.config);
    const previa = l.reservas.find((r) => r.id === input.clave);
    if (previa) {
      // Doble toque o reintento: la misma reserva, sin otro mail.
      if (!mismoPedidoPanel(previa, input)) return error("datos_invalidos");
      return { ok: true, data: { reserva: previa, mesaAnterior: previa.mesaId, mesaCambio: false, nueva: false, conflicto: false }, config, mesas: l.mesas };
    }
    const invalida = validarFechaHora(l, input.fecha, input.hora, ahora);
    if (invalida) return invalida;
    const mesa = resolverMesa(input.personas, input.fecha, input.hora, input, l);
    if (!mesa.ok) return mesa;
    if (!hayTiempoParaEscribir(deps, inicio, ESCRITURA_MS)) return error("servicio_no_disponible");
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
      mesaId: mesa.data.mesaId,
      compartida: mesa.data.compartida,
      forzada: mesa.data.forzada,
      estado: "confirmada",
      origen: "panel",
      creadoEn: momento,
      actualizadoEn: momento,
    };
    const escrito = await deps.repo.agregarReserva(reserva);
    if (!escrito.ok) {
      // La fila pudo llegar aunque la respuesta no (timeout): se relee antes de rendirse, como la web.
      const releida = await deps.repo.leerParaEscribir().catch(() => falla("servicio_no_disponible" as const));
      if (!releida.ok || !releida.data.reservas.some((r) => r.id === reserva.id)) return error("servicio_no_disponible");
    }
    const data = { reserva, mesaAnterior: "", mesaCambio: false, nueva: true, conflicto: false };
    return { ok: true, data, aviso: { evento: "confirmacion", reserva }, config, mesas: l.mesas };
  });
}

/**
 * modificarReserva (AD-20): cambia fecha, hora, personas, mesa y datos del cliente de una reserva `confirmada`.
 * Si cambian fecha, hora o personas, revalida la mesa actual sin contarse a sí misma y, si no alcanza, asigna otra.
 * Cambiar el día vacía Llegaron, Mesa liberada y el recordatorio. Avisa `modificacion` si cambian fecha, hora o
 * personas. "Cambiar mesa" es esta misma operación con `mesaIds`.
 */
export async function modificarReserva(id: string, cambios: CambiosPanel, deps: DepsReservas): Promise<ResultadoPanel<ReservaPanel>> {
  const ahora = reloj(deps);
  return operar(deps, "panel_reserva_modificada", async (l, inicio) => {
    const config = armarConfig(l.config);
    const r = l.reservas.find((x) => x.id === id);
    if (!r) return error("no_encontrada");
    if (r.estado !== "confirmada") return error("transicion_invalida");
    // Una reserva de un día que ya pasó no se edita (ni se le manda un mail de cambio).
    if (r.fecha < fechaEnChalten(ahora)) return error("fuera_de_servicio");
    const fecha = cambios.fecha ?? r.fecha;
    const hora = cambios.hora ?? r.hora;
    const personas = cambios.personas ?? r.personas;
    const cambiaDia = fecha !== r.fecha;
    const cambiaCupo = cambiaDia || hora !== r.hora || personas !== r.personas;
    const eligeMesa = (cambios.mesaIds ?? []).length > 0 && (cambios.mesaIds ?? []).join(",") !== mesasDe(r).join(",");
    if (cambiaDia || hora !== r.hora) {
      const invalida = validarFechaHora(l, fecha, hora, ahora);
      if (invalida) return invalida;
    }
    let mesa = { mesaId: r.mesaId, compartida: r.compartida, forzada: r.forzada };
    if (cambiaCupo || eligeMesa || cambios.forzar) {
      const m = resolverMesa(personas, fecha, hora, eligeMesa ? cambios : { forzar: cambios.forzar }, sinReserva(l, id), mesasDe(r));
      if (!m.ok) return m;
      mesa = m.data;
    }
    const despues: Reserva = {
      ...r,
      fecha,
      hora,
      personas,
      nombre: cambios.nombre ?? r.nombre,
      telefono: cambios.telefono ?? r.telefono,
      email: cambios.email ?? r.email,
      nota: cambios.nota === undefined ? r.nota : cambios.nota || undefined,
      ...mesa,
      ...(cambiaDia ? { llegoEn: undefined, liberadaEn: undefined, recordatorioEnviado: undefined } : {}),
      actualizadoEn: ahora.toISOString(),
    };
    const fallo = await guardar(deps, inicio, r, despues);
    if (fallo) return fallo;
    const data = { reserva: despues, mesaAnterior: r.mesaId, mesaCambio: despues.mesaId !== r.mesaId, conflicto: false };
    return cambiaCupo ? { ok: true, data, aviso: { evento: "modificacion", reserva: despues }, config, mesas: l.mesas } : { ok: true, data, config, mesas: l.mesas };
  });
}

export type EstadoPanel = "confirmada" | "cancelada" | "no_vino";

/**
 * cambiarEstado (AD-5): `confirmada → cancelada` (avisa `cancelacion`), `confirmada → no_vino` (hoy o ayer) y
 * `cancelada | no_vino → confirmada` ("Restaurar" y "Sí vino", sin mail): revalida la misma mesa sin contarse a
 * sí misma; si no está libre, `asignarMesa` con canal panel; si no hay, `sin_cupo` salvo forzar.
 */
export async function cambiarEstado(id: string, estado: EstadoPanel, eleccion: EleccionMesa, deps: DepsReservas): Promise<ResultadoPanel<ReservaPanel>> {
  const ahora = reloj(deps);
  return operar(deps, `panel_reserva_${estado}`, async (l, inicio) => {
    const config = armarConfig(l.config);
    const r = l.reservas.find((x) => x.id === id);
    if (!r) return error("no_encontrada");
    let despues: Reserva = { ...r, estado, actualizadoEn: ahora.toISOString() };
    if (estado === "confirmada") {
      if (r.estado === "confirmada") return error("transicion_invalida");
      const m = resolverMesa(r.personas, r.fecha, r.hora, eleccion, sinReserva(l, id), mesasDe(r));
      if (!m.ok) return m;
      despues = { ...despues, ...m.data };
    } else {
      if (r.estado !== "confirmada") return error("transicion_invalida");
      if (estado === "no_vino" && !esDeServicio(r.fecha, ahora)) return error("fuera_de_servicio");
    }
    const fallo = await guardar(deps, inicio, r, despues);
    if (fallo) return fallo;
    const data = { reserva: despues, mesaAnterior: r.mesaId, mesaCambio: despues.mesaId !== r.mesaId, conflicto: false };
    // Cancelar una reserva que ya pasó (misma regla que yaPaso de la web) se guarda, pero no se le avisa al cliente.
    const avisar = estado === "cancelada" && !esPasada(r.fecha, r.hora, ahora, { minutos_anticipacion_min: 0 });
    return avisar ? { ok: true, data, aviso: { evento: "cancelacion", reserva: despues }, config, mesas: l.mesas } : { ok: true, data, config, mesas: l.mesas };
  });
}

/** marcarLlegada (AD-5): "Llegaron" escribe `llego_en`; deshacer la vacía (y también `liberada_en`). */
export async function marcarLlegada(id: string, { deshacer = false }: { deshacer?: boolean }, deps: DepsReservas): Promise<ResultadoPanel<ReservaPanel>> {
  const ahora = reloj(deps);
  return operar(deps, deshacer ? "panel_llegada_deshecha" : "panel_llegada", async (l, inicio) => {
    const r = l.reservas.find((x) => x.id === id);
    if (!r) return error("no_encontrada");
    if (r.estado !== "confirmada") return error("transicion_invalida");
    if (!esDeServicio(r.fecha, ahora)) return error("fuera_de_servicio");
    const despues: Reserva = deshacer
      ? { ...r, llegoEn: undefined, liberadaEn: undefined, actualizadoEn: ahora.toISOString() }
      : { ...r, llegoEn: r.llegoEn ?? ahora.toISOString(), actualizadoEn: ahora.toISOString() };
    const fallo = await guardar(deps, inicio, r, despues);
    if (fallo) return fallo;
    const conflicto = conflictoDe(despues, { ...l, reservas: l.reservas.map((x) => (x.id === id ? despues : x)) }) !== null;
    return { ok: true, data: { reserva: despues, mesaAnterior: r.mesaId, mesaCambio: false, conflicto }, config: armarConfig(l.config), mesas: l.mesas };
  });
}

/**
 * liberarMesa (AD-5): "Mesa liberada" escribe `liberada_en` y exige `llego_en`. Deshacer ("Volver a ocupar la
 * mesa") la vacía y puede dejar la reserva en conflicto si otra tomó la mesa: se informa en `conflicto`.
 */
export async function liberarMesa(id: string, { deshacer = false }: { deshacer?: boolean }, deps: DepsReservas): Promise<ResultadoPanel<ReservaPanel>> {
  const ahora = reloj(deps);
  return operar(deps, deshacer ? "panel_liberacion_deshecha" : "panel_mesa_liberada", async (l, inicio) => {
    const r = l.reservas.find((x) => x.id === id);
    if (!r) return error("no_encontrada");
    if (r.estado !== "confirmada") return error("transicion_invalida");
    if (!esDeServicio(r.fecha, ahora)) return error("fuera_de_servicio");
    if (!deshacer && !r.llegoEn) return error("sin_llegada");
    const despues: Reserva = deshacer
      ? { ...r, liberadaEn: undefined, actualizadoEn: ahora.toISOString() }
      : { ...r, liberadaEn: r.liberadaEn ?? ahora.toISOString(), actualizadoEn: ahora.toISOString() };
    const fallo = await guardar(deps, inicio, r, despues);
    if (fallo) return fallo;
    const conflicto = conflictoDe(despues, { ...l, reservas: l.reservas.map((x) => (x.id === id ? despues : x)) }) !== null;
    return { ok: true, data: { reserva: despues, mesaAnterior: r.mesaId, mesaCambio: false, conflicto }, config: armarConfig(l.config), mesas: l.mesas };
  });
}

/** resolverAviso (AD-6): "Ya le avisé" vacía `aviso_error`. */
export async function resolverAviso(id: string, deps: DepsReservas): Promise<ResultadoPanel<ReservaPanel>> {
  const ahora = reloj(deps);
  return operar(deps, "panel_aviso_resuelto", async (l, inicio) => {
    const r = l.reservas.find((x) => x.id === id);
    if (!r) return error("no_encontrada");
    const despues: Reserva = { ...r, avisoError: undefined, actualizadoEn: ahora.toISOString() };
    const fallo = await guardar(deps, inicio, r, despues);
    if (fallo) return fallo;
    return { ok: true, data: { reserva: despues, mesaAnterior: r.mesaId, mesaCambio: false, conflicto: false }, config: armarConfig(l.config), mesas: l.mesas };
  });
}

// ── Bloqueos (AD-19) ─────────────────────────────────────────────────────────────────────────────────────

export type ResultadoBloqueo = { bloqueos: Bloqueo[]; anulados: string[]; afectadas: Reserva[] };

const diaEntero = (b: Bloqueo) => !b.horaDesde && !b.horaHasta;

/** Reservas `confirmada` que un bloqueo deja en un día u horario cerrado (pasan a Avisos; nada se cancela solo). */
const afectadasPor = (b: Pick<Bloqueo, "desde" | "hasta" | "horaDesde" | "horaHasta">, reservas: Reserva[]) =>
  reservas.filter((r) => r.estado === "confirmada" && bloqueoCubre({ ...b, id: "", estado: "activo" }, r.fecha, r.hora));

async function escribirBloqueos(deps: DepsReservas, inicio: number, agregar: Bloqueo[], anular: string[]): Promise<FallaPanel | null> {
  if (!agregar.length && !anular.length) return null;
  // Una sola escritura: con anulaciones, relectura de las celdas id + escritura; si no, solo la escritura.
  if (!hayTiempoParaEscribir(deps, inicio, anular.length ? ACTUALIZACION_MS : ESCRITURA_MS)) {
    log({ evento: "panel_presupuesto_agotado", hoja: "Bloqueos" });
    return error("servicio_no_disponible");
  }
  const r = await deps.repo.escribirBloqueos({ agregar, anular });
  return r.ok ? null : error("servicio_no_disponible");
}

function validarBloqueo(b: BloqueoNuevo, ahora: Date): FallaPanel | null {
  const campos: string[] = [];
  if (!esFecha(b.desde) || b.desde < fechaEnChalten(ahora)) campos.push("desde");
  if (!esFecha(b.hasta) || b.hasta < b.desde) campos.push("hasta");
  const conHoras = Boolean(b.horaDesde || b.horaHasta);
  if (conHoras && (!esHora(b.horaDesde) || !esHora(b.horaHasta) || (b.horaDesde as string) >= (b.horaHasta as string))) campos.push("horas");
  return campos.length ? error("datos_invalidos", { campos }) : null;
}

const nuevoBloqueo = (b: BloqueoNuevo, creadoPor: string, ahora: Date): Bloqueo => ({
  id: ulid(ahora.getTime()),
  desde: b.desde,
  hasta: b.hasta,
  horaDesde: b.horaDesde || undefined,
  horaHasta: b.horaHasta || undefined,
  motivo: b.motivo?.trim() || undefined,
  estado: "activo",
  creadoPor,
  creadoEn: ahora.toISOString(),
});

/** crearBloqueo: cerrar varios días o unas horas. Uno igual y activo no se repite. */
export async function crearBloqueo(entrada: BloqueoNuevo, creadoPor: string, deps: DepsReservas): Promise<ResultadoPanel<ResultadoBloqueo>> {
  const ahora = reloj(deps);
  return operar(deps, "panel_bloqueo_creado", async (l, inicio) => {
    const invalido = validarBloqueo(entrada, ahora);
    if (invalido) return invalido;
    const config = armarConfig(l.config);
    const igual = l.bloqueos.find(
      (b) => b.estado === "activo" && b.desde === entrada.desde && b.hasta === entrada.hasta && (b.horaDesde ?? "") === (entrada.horaDesde ?? "") && (b.horaHasta ?? "") === (entrada.horaHasta ?? ""),
    );
    const afectadas = afectadasPor(entrada, l.reservas);
    if (igual) return { ok: true, data: { bloqueos: [], anulados: [], afectadas }, config, mesas: l.mesas };
    const b = nuevoBloqueo(entrada, creadoPor, ahora);
    const fallo = await escribirBloqueos(deps, inicio, [b], []);
    if (fallo) return fallo;
    return { ok: true, data: { bloqueos: [b], anulados: [], afectadas }, config, mesas: l.mesas };
  });
}

/** anularBloqueo: "Abrir estas horas" (o cualquier bloqueo). Si ya está anulado, no hace nada. */
export async function anularBloqueo(id: string, deps: DepsReservas): Promise<ResultadoPanel<ResultadoBloqueo>> {
  return operar(deps, "panel_bloqueo_anulado", async (l, inicio) => {
    const b = l.bloqueos.find((x) => x.id === id);
    if (!b) return error("no_encontrada");
    const config = armarConfig(l.config);
    if (b.estado !== "activo") return { ok: true, data: { bloqueos: [], anulados: [], afectadas: [] }, config, mesas: l.mesas };
    const fallo = await escribirBloqueos(deps, inicio, [], [id]);
    if (fallo) return fallo;
    return { ok: true, data: { bloqueos: [], anulados: [id], afectadas: [] }, config, mesas: l.mesas };
  });
}

/** cerrarDia (AD-19): idempotente; si un bloqueo activo de día entero ya lo cubre, no crea otro. */
export async function cerrarDia(fecha: string, motivo: string | undefined, creadoPor: string, deps: DepsReservas): Promise<ResultadoPanel<ResultadoBloqueo>> {
  const ahora = reloj(deps);
  return operar(deps, "panel_dia_cerrado", async (l, inicio) => {
    const invalido = validarBloqueo({ desde: fecha, hasta: fecha }, ahora);
    if (invalido) return invalido;
    const config = armarConfig(l.config);
    const afectadas = afectadasPor({ desde: fecha, hasta: fecha }, l.reservas);
    if (l.bloqueos.some((b) => diaEntero(b) && bloqueoCubre(b, fecha))) return { ok: true, data: { bloqueos: [], anulados: [], afectadas }, config, mesas: l.mesas };
    const b = nuevoBloqueo({ desde: fecha, hasta: fecha, motivo }, creadoPor, ahora);
    const fallo = await escribirBloqueos(deps, inicio, [b], []);
    if (fallo) return fallo;
    return { ok: true, data: { bloqueos: [b], anulados: [], afectadas }, config, mesas: l.mesas };
  });
}

/**
 * abrirDia (AD-19): anula los bloqueos activos de día entero que cubren la fecha y, en la misma escritura, recrea
 * como bloqueos nuevos los tramos del rango que quedan antes y después. Las horas cerradas de ese día no se tocan.
 */
export async function abrirDia(fecha: string, creadoPor: string, deps: DepsReservas): Promise<ResultadoPanel<ResultadoBloqueo>> {
  const ahora = reloj(deps);
  return operar(deps, "panel_dia_abierto", async (l, inicio) => {
    if (!esFecha(fecha)) return error("datos_invalidos", { campos: ["fecha"] });
    const config = armarConfig(l.config);
    const cubren = l.bloqueos.filter((b) => diaEntero(b) && bloqueoCubre(b, fecha));
    const tramos: Bloqueo[] = cubren.flatMap((b) => {
      const resto = (desde: string, hasta: string) => ({ ...nuevoBloqueo({ desde, hasta, motivo: b.motivo }, b.creadoPor ?? creadoPor, ahora), id: ulid() });
      return [...(b.desde < fecha ? [resto(b.desde, sumarDias(fecha, -1))] : []), ...(b.hasta > fecha ? [resto(sumarDias(fecha, 1), b.hasta)] : [])];
    });
    const anulados = cubren.map((b) => b.id);
    const fallo = await escribirBloqueos(deps, inicio, tramos, anulados);
    if (fallo) return fallo;
    return { ok: true, data: { bloqueos: tramos, anulados, afectadas: [] }, config, mesas: l.mesas };
  });
}
