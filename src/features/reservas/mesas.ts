// Cupo por inventario de mesas (AD-4) y ventana del widget (AD-15). Funciones puras, sin E/S: las usan la
// página (vía servidor), crearReserva y, más adelante, el panel. No hay otra implementación.
import { diaSemana, instante, rangoFechas } from "@/lib/fechas";
import { falla, ok, type Resultado } from "@/lib/resultado";
import {
  esPasada,
  estadoDelDia,
  horasDelDia,
  ventanaReserva,
  type ConfigReservas,
  type DiaVentana,
  type Horario,
  type HoraVentana,
  type VentanaPersonas,
  type VentanaPorPersonas,
} from "./contrato";
import type { Bloqueo, Canal, Mesa, Reserva, Snapshot } from "./tipos";

/** Ids de mesa de una reserva ("5,7" → ["5", "7"]). */
export const mesasDe = (r: Pick<Reserva, "mesaId">): string[] =>
  r.mesaId
    .split(",")
    .map((s) => s.trim())
    .filter(Boolean);

/**
 * Una reserva `confirmada` de esa fecha ocupa sus mesas en `h` salvo que tenga `liberada_en` anterior (o igual)
 * al instante de `h`. Sin `liberada_en` ocupa toda la fecha, también los horarios anteriores a su hora.
 * `cancelada` y `no_vino` nunca ocupan.
 */
export function ocupa(reserva: Reserva, fecha: string, h: string): boolean {
  if (reserva.estado !== "confirmada" || reserva.fecha !== fecha) return false;
  if (!reserva.liberadaEn) return true;
  const liberada = Date.parse(reserva.liberadaEn);
  if (Number.isNaN(liberada)) return true;
  return liberada > instante(fecha, h).getTime();
}

/** Mesa propia: `max_personas` si nadie la ocupa en `h`, si no 0. Compartida: lo que queda. */
export function lugaresLibres(mesa: Mesa, fecha: string, h: string, reservas: Reserva[]): number {
  const enLaMesa = reservas.filter((r) => mesasDe(r).includes(mesa.id) && ocupa(r, fecha, h));
  if (!mesa.compartida) return enLaMesa.length ? 0 : mesa.maxPersonas;
  return Math.max(0, mesa.maxPersonas - enLaMesa.reduce((s, r) => s + r.personas, 0));
}

/**
 * Hasta qué hora una mesa queda libre para quien llega sin reservar (tablero del panel): la hora de la primera
 * reserva confirmada sin liberar de esa fecha. null: libre toda la noche.
 */
export function libreHasta(mesa: Mesa, fecha: string, reservas: Reserva[]): string | null {
  const horas = reservas
    .filter((r) => r.estado === "confirmada" && r.fecha === fecha && !r.liberadaEn && mesasDe(r).includes(mesa.id))
    .map((r) => r.hora)
    .sort();
  return horas[0] ?? null;
}

/** Un bloqueo `activo` cubre `h` si desde ≤ fecha ≤ hasta y, con horas, hora_desde ≤ h < hora_hasta (AD-19). */
export function bloqueoCubre(b: Bloqueo, fecha: string, h?: string): boolean {
  if (b.estado !== "activo" || fecha < b.desde || fecha > b.hasta) return false;
  if (!b.horaDesde && !b.horaHasta) return true;
  if (h === undefined) return false;
  return (!b.horaDesde || b.horaDesde <= h) && (!b.horaHasta || h < b.horaHasta);
}

export const bloqueada = (bloqueos: Bloqueo[], fecha: string, h: string) => bloqueos.some((b) => bloqueoCubre(b, fecha, h));

const admite = (m: Mesa, p: number, canal: Canal) => m.activo && (canal !== "web" || m.web) && m.minPersonas <= p && p <= m.maxPersonas;

/** ¿Alguna mesa activa (web, si el canal es web) admite `p` personas? Si no, es `grupo_grande`. */
export const algunaMesaAdmite = (p: number, canal: Canal, mesas: Mesa[]) => mesas.some((m) => admite(m, p, canal));

export type ErrorAsignacion = "sin_cupo" | "grupo_grande";

/**
 * Mesa para `p` personas en (fecha, h). Primero las propias, por `max − min`, `max` y `orden`, todo ascendente;
 * si no hay, la compartida con menos lugares libres que alcance, y a igualdad por `orden`.
 * Ningún bloqueo activo puede cubrir la fecha y hora.
 */
export function asignarMesa(p: number, fecha: string, h: string, canal: Canal, snapshot: Snapshot): Resultado<Mesa, ErrorAsignacion> {
  const { mesas, reservas, bloqueos } = snapshot;
  if (!algunaMesaAdmite(p, canal, mesas)) return falla("grupo_grande");
  if (bloqueada(bloqueos, fecha, h)) return falla("sin_cupo");
  const candidatas = mesas.filter((m) => admite(m, p, canal)).map((m) => ({ m, libres: lugaresLibres(m, fecha, h, reservas) }));
  const propias = candidatas
    .filter(({ m, libres }) => !m.compartida && libres >= p)
    .sort(
      (a, b) =>
        a.m.maxPersonas - a.m.minPersonas - (b.m.maxPersonas - b.m.minPersonas) || a.m.maxPersonas - b.m.maxPersonas || a.m.orden - b.m.orden,
    );
  if (propias.length) return ok(propias[0].m);
  const compartidas = candidatas.filter(({ m, libres }) => m.compartida && libres >= p).sort((a, b) => a.libres - b.libres || a.m.orden - b.m.orden);
  if (compartidas.length) return ok(compartidas[0].m);
  return falla("sin_cupo");
}

export type ContextoVentana = { horarios: Horario[]; config: ConfigReservas; ahora: Date; snapshot: Snapshot };

/**
 * consultarVentana(personas): por cada día de la ventana, su estado y el de cada horario. Corre solo en el
 * servidor. Como una reserva ocupa su mesa toda la fecha, las horas de un día solo difieren por bloqueos por
 * hora, la anticipación o Horarios. `foto` es la clave de la foto de la mesa compartida que se asignaría.
 */
export function consultarVentana(personas: number, { horarios, config, ahora, snapshot }: ContextoVentana): VentanaPersonas {
  const grupoGrande = !algunaMesaAdmite(personas, "web", snapshot.mesas);
  const { desde, hasta } = ventanaReserva(ahora, config);
  const dias: DiaVentana[] = [];
  for (const fecha of rangoFechas(desde, hasta)) {
    let foto: string | undefined;
    const horas = horasDelDia(horarios, diaSemana(fecha)).map((hora): HoraVentana => {
      if (bloqueada(snapshot.bloqueos, fecha, hora)) return { hora, estado: "bloqueada", compartida: false };
      if (esPasada(fecha, hora, ahora, config)) return { hora, estado: "pasada", compartida: false };
      const m = asignarMesa(personas, fecha, hora, "web", snapshot);
      if (!m.ok) return { hora, estado: "completo", compartida: false };
      if (!m.data.compartida) return { hora, estado: "libre", compartida: false };
      foto ??= m.data.foto;
      return { hora, estado: "compartida", compartida: true };
    });
    const estado = estadoDelDia(horas);
    if (estado === null) continue;
    dias.push(foto ? { fecha, estado, horas, foto } : { fecha, estado, horas });
  }
  return { grupoGrande, dias };
}

/**
 * La ventana de 1 a `max_personas_reserva` personas que la página manda al widget, sin pasar de la mesa web
 * activa más grande: para más personas ninguna mesa admite y el widget ya ofrece WhatsApp (grupo_grande).
 */
export function ventanaPorPersonas(ctx: ContextoVentana): VentanaPorPersonas {
  const mayor = Math.max(0, ...ctx.snapshot.mesas.filter((m) => m.activo && m.web).map((m) => m.maxPersonas));
  const tope = Math.min(ctx.config.max_personas_reserva, mayor);
  const salida: VentanaPorPersonas = {};
  for (let p = 1; p <= tope; p++) salida[p] = consultarVentana(p, ctx);
  return salida;
}
