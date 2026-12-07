// Lo que muestra el panel (AD-4, AD-8, AD-19), en funciones puras y sin E/S: el tablero y la lista de Hoy, la
// Semana y las secciones de Avisos. Usan las mismas funciones de cupo que la web (tables.ts); acá no hay reglas
// nuevas, solo cómo se ven. El panel está solo en español (AD-8), así que los textos se arman acá.
import type { Config } from "@/features/config/types";
import { diaSemana, horaEnChalten, instante, rangoFechas, sumarDias, sumarMinutos, fechaEnChalten } from "@/lib/dates";
import { horasDelDia, type Horario } from "./contract";
import { bloqueada, bloqueoCubre, libreHasta, lugaresLibres, mesasDe, ocupa } from "./tables";
import type { Bloqueo, Mesa, ProblemaFila, Reserva, Snapshot } from "./types";

/** "19:00" → "19"; "19:30" se queda. */
export const horaCorta = (h: string) => (h.endsWith(":00") ? String(Number(h.slice(0, 2))) : h);
/** Hora de El Chaltén de un timestamp ISO ("2026-11-27T21:05:00Z" → "18:05"). */
export const horaDe = (iso: string) => {
  const t = Date.parse(iso);
  return Number.isNaN(t) ? "" : horaEnChalten(new Date(t));
};
export const personasTexto = (n: number) => `${n} ${n === 1 ? "persona" : "personas"}`;

/** "mesa 1", "mesas 7 y 8", "sin mesa". */
export function mesasTexto(r: Pick<Reserva, "mesaId">): string {
  const ids = mesasDe(r);
  if (!ids.length) return "sin mesa";
  if (ids.length === 1) return `mesa ${ids[0]}`;
  return `mesas ${ids.slice(0, -1).join(", ")} y ${ids[ids.length - 1]}`;
}

/** Capacidad escrita de una mesa: "2 lugares", "3 a 4", "8 lugares, compartida". */
export function capacidad(m: Mesa): string {
  if (m.compartida) return `${m.maxPersonas} lugares, compartida`;
  if (m.minPersonas === m.maxPersonas) return `${m.maxPersonas} ${m.maxPersonas === 1 ? "lugar" : "lugares"}`;
  return `${m.minPersonas} a ${m.maxPersonas}`;
}
/** Para lectores: "2 lugares", "3 a 4 lugares", "compartida, 8 lugares". */
export function capacidadLarga(m: Mesa): string {
  if (m.compartida) return `compartida, ${m.maxPersonas} lugares`;
  if (m.minPersonas === m.maxPersonas) return capacidad(m);
  return `${m.minPersonas} a ${m.maxPersonas} lugares`;
}

/**
 * Por qué una reserva confirmada está "en conflicto" (AD-4), o null: alguna de sus mesas no existe o está inactiva,
 * o sin `forzada` comparte una mesa propia ocupada en la misma hora con otra (o se pasa de los lugares de una
 * compartida). El panel la muestra; nada se corrige solo.
 */
export function conflictoDe(r: Reserva, snap: Snapshot): string | null {
  if (r.estado !== "confirmada") return null;
  const ids = mesasDe(r);
  if (!ids.length) return "no tiene mesa";
  for (const id of ids) {
    const m = snap.mesas.find((x) => x.id === id);
    if (!m) return `la mesa ${id} no existe`;
    if (!m.activo) return `la mesa ${id} está inactiva`;
  }
  if (r.forzada) return null;
  for (const id of ids) {
    const m = snap.mesas.find((x) => x.id === id) as Mesa;
    const otras = snap.reservas.filter((o) => o.id !== r.id && mesasDe(o).includes(id));
    if (!m.compartida) {
      // Se pisan si las dos ocupan la mesa a la hora de la que llega más tarde: una reserva liberada antes de
      // esa hora dejó la mesa para la otra (Flujo 3: García libera la 7 a las 19:40 para la de las 20).
      const choca = otras.find((o) => {
        const h = r.hora > o.hora ? r.hora : o.hora;
        return ocupa(r, r.fecha, h) && ocupa(o, r.fecha, h);
      });
      if (choca) return `la mesa ${id} también la tiene ${choca.nombre}`;
    } else if (ocupa(r, r.fecha, r.hora) && lugaresLibres(m, r.fecha, r.hora, snap.reservas.filter((o) => o.id !== r.id)) < r.personas) {
      return `la mesa ${id} se pasa de lugares`;
    }
  }
  return null;
}

/** Mesa inexistente, inactiva o vacía: va en la fila "Sin mesa · revisar" en lugar de una fila de mesa. */
export const sinMesaValida = (r: Reserva, mesas: Mesa[]) => {
  const ids = mesasDe(r);
  return !ids.length || ids.some((id) => !mesas.find((m) => m.id === id && m.activo));
};

export type EstadoItem = "confirmada" | "llegaron" | "liberada" | "tolerancia" | "revisar";

/** Una reserva como se ve en el tablero, la lista y la hoja. */
export type ItemReserva = {
  reserva: Reserva;
  estado: EstadoItem;
  /** La frase del estado: "llegaron 18:05", "pasó la tolerancia · 18:15", "revisar mesa: la mesa 5 está inactiva". */
  texto: string;
  /** Hora en que vence la tolerancia, si ya pasó (para subir "No vino" en la hoja). */
  tolerancia: string | null;
  conflicto: string | null;
};

/** Hora + tolerancia_min, en HH:mm. */
export const finTolerancia = (r: Pick<Reserva, "fecha" | "hora">, toleranciaMin: number) => horaEnChalten(sumarMinutos(instante(r.fecha, r.hora), toleranciaMin));

export function itemDe(r: Reserva, snap: Snapshot, ahora: Date, toleranciaMin: number): ItemReserva {
  const conflicto = conflictoDe(r, snap);
  const vence = sumarMinutos(instante(r.fecha, r.hora), toleranciaMin);
  const paso = r.estado === "confirmada" && !r.llegoEn && !r.liberadaEn && ahora.getTime() > vence.getTime();
  const tolerancia = paso ? horaEnChalten(vence) : null;
  let estado: EstadoItem = "confirmada";
  let texto = r.estado === "cancelada" ? "cancelada" : r.estado === "no_vino" ? "no vino" : "confirmada";
  if (r.estado === "confirmada") {
    if (conflicto) [estado, texto] = ["revisar", `revisar mesa: ${conflicto}`];
    else if (r.liberadaEn) [estado, texto] = ["liberada", `liberada ${horaDe(r.liberadaEn)}`];
    else if (r.llegoEn) [estado, texto] = ["llegaron", `llegaron ${horaDe(r.llegoEn)}`];
    else if (tolerancia) [estado, texto] = ["tolerancia", `pasó la tolerancia · ${tolerancia}`];
  }
  return { reserva: r, estado, texto, tolerancia, conflicto };
}

/** Nombre accesible del botón de una reserva: "Mesa 1, Dupont, 2 personas, 18:00, pasó la tolerancia a las 18:15". */
export function nombreAccesible(item: ItemReserva, mesa?: string): string {
  const r = item.reserva;
  const estado = item.estado === "tolerancia" ? `pasó la tolerancia a las ${item.tolerancia}` : item.texto;
  return [mesa, r.nombre, personasTexto(r.personas), r.hora, estado].filter(Boolean).join(", ");
}

export type CeldaTablero =
  | { tipo: "libre"; desde: number; span: number; texto: string }
  | { tipo: "reservas"; desde: number; span: number; items: ItemReserva[] }
  | { tipo: "compartida"; desde: number; span: number; ocupados: number; max: number; items: ItemReserva[] };

export type FilaTablero = { mesa: Mesa; celdas: CeldaTablero[] };

export type Resumen = { reservas: number; personas: number; libres: { hora: string; mesas: number }[] };

export type GrupoLista = { hora: string; items: (ItemReserva & { mesa: string })[]; libres: string[] };

export type Dia = {
  fecha: string;
  horas: string[];
  filas: FilaTablero[];
  sinMesa: ItemReserva[];
  resumen: Resumen;
  grupos: GrupoLista[];
  revisar: ItemReserva[];
  bajas: ItemReserva[];
};

export type ContextoDia = { fecha: string; horarios: Horario[]; snapshot: Snapshot; config: Pick<Config, "tolerancia_min">; ahora: Date };

/** Horas de Horarios de ese día, más las de reservas cargadas a otra hora (para que ninguna quede afuera). */
export function horasDeDia(fecha: string, horarios: Horario[], reservas: Reserva[]): string[] {
  const base = horasDelDia(horarios, diaSemana(fecha));
  const extra = reservas.filter((r) => r.fecha === fecha && r.estado === "confirmada").map((r) => r.hora);
  return [...new Set([...base, ...extra])].sort();
}

/** Desde qué columna hasta cuál se ve una reserva: desde su hora hasta el final, o hasta que se libera. */
function rango(r: Reserva, horas: string[]): [number, number] {
  let desde = horas.findIndex((h) => h >= r.hora);
  if (desde < 0) desde = horas.length - 1;
  let hasta = desde;
  for (let j = desde; j < horas.length; j++) if (ocupa(r, r.fecha, horas[j])) hasta = j;
  return [desde, hasta];
}

function filaPropia(mesa: Mesa, items: ItemReserva[], horas: string[]): CeldaTablero[] {
  const grupos: { desde: number; hasta: number; items: ItemReserva[] }[] = [];
  for (const it of [...items].sort((a, b) => a.reserva.hora.localeCompare(b.reserva.hora))) {
    const [desde, hasta] = rango(it.reserva, horas);
    const ultimo = grupos[grupos.length - 1];
    // Dos reservas que se pisan van en la misma celda (las dos dicen "revisar mesa").
    if (ultimo && desde <= ultimo.hasta) {
      ultimo.hasta = Math.max(ultimo.hasta, hasta);
      ultimo.items.push(it);
    } else grupos.push({ desde, hasta, items: [it] });
  }
  const celdas: CeldaTablero[] = [];
  let col = 0;
  for (let g = 0; g <= grupos.length; g++) {
    const sig = grupos[g];
    const fin = sig ? sig.desde : horas.length;
    if (fin > col) {
      const proxima = sig?.items.find((i) => !i.reserva.liberadaEn);
      celdas.push({ tipo: "libre", desde: col, span: fin - col, texto: proxima ? `libre hasta las ${horaCorta(proxima.reserva.hora)}` : "libre" });
    }
    if (sig) {
      celdas.push({ tipo: "reservas", desde: sig.desde, span: sig.hasta - sig.desde + 1, items: sig.items });
      col = sig.hasta + 1;
    }
  }
  return celdas;
}

/** Lugares ocupados de una compartida: el máximo de la noche. */
const ocupadosCompartida = (m: Mesa, fecha: string, horas: string[], reservas: Reserva[]) =>
  Math.max(0, ...horas.map((h) => m.maxPersonas - lugaresLibres(m, fecha, h, reservas)));

/** Todo lo de Hoy para una fecha: tablero, "Sin mesa · revisar", resumen, lista, para revisar y bajas. */
export function armarDia({ fecha, horarios, snapshot, config, ahora }: ContextoDia): Dia {
  const delDia = snapshot.reservas.filter((r) => r.fecha === fecha);
  const confirmadas = delDia.filter((r) => r.estado === "confirmada");
  const horas = horasDeDia(fecha, horarios, snapshot.reservas);
  const item = (r: Reserva) => itemDe(r, snapshot, ahora, config.tolerancia_min);
  const items = new Map(confirmadas.map((r) => [r.id, item(r)]));
  const activas = snapshot.mesas.filter((m) => m.activo).sort((a, b) => a.orden - b.orden || a.id.localeCompare(b.id));

  const filas: FilaTablero[] = activas.map((mesa) => {
    const deLaMesa = confirmadas.filter((r) => mesasDe(r).includes(mesa.id)).map((r) => items.get(r.id) as ItemReserva);
    if (!horas.length) return { mesa, celdas: [] };
    if (mesa.compartida) {
      return {
        mesa,
        celdas: deLaMesa.length
          ? [{ tipo: "compartida", desde: 0, span: horas.length, ocupados: ocupadosCompartida(mesa, fecha, horas, confirmadas), max: mesa.maxPersonas, items: deLaMesa }]
          : [{ tipo: "libre", desde: 0, span: horas.length, texto: `libre · ${mesa.maxPersonas} lugares` }],
      };
    }
    return { mesa, celdas: filaPropia(mesa, deLaMesa, horas) };
  });

  const sinMesa = confirmadas.filter((r) => sinMesaValida(r, snapshot.mesas)).map((r) => items.get(r.id) as ItemReserva);
  const revisar = confirmadas.map((r) => items.get(r.id) as ItemReserva).filter((i) => i.conflicto);

  const resumen: Resumen = {
    reservas: confirmadas.length,
    personas: confirmadas.reduce((s, r) => s + r.personas, 0),
    libres: horas.map((hora) => ({ hora, mesas: activas.filter((m) => lugaresLibres(m, fecha, hora, confirmadas) > 0).length })),
  };

  const textoMesa = (r: Reserva) => {
    const ids = mesasDe(r);
    const compartida = ids.length === 1 ? activas.find((m) => m.id === ids[0] && m.compartida) : undefined;
    return compartida ? `${mesasTexto(r)} · ${ocupadosCompartida(compartida, fecha, horas, confirmadas)} de ${compartida.maxPersonas} lugares` : mesasTexto(r);
  };
  const grupos: GrupoLista[] = horas.map((hora) => ({
    hora,
    items: confirmadas
      .filter((r) => r.hora === hora)
      .sort((a, b) => a.nombre.localeCompare(b.nombre))
      .map((r) => ({ ...(items.get(r.id) as ItemReserva), mesa: textoMesa(r) })),
    libres: activas
      .filter((m) => lugaresLibres(m, fecha, hora, confirmadas) > 0)
      .map((m) => {
        if (m.compartida) return `mesa ${m.id} (${lugaresLibres(m, fecha, hora, confirmadas)} lugares)`;
        const hasta = libreHasta(m, fecha, confirmadas);
        return hasta && hasta > hora ? `mesa ${m.id} (hasta las ${horaCorta(hasta)})` : `mesa ${m.id}`;
      }),
  }));

  const bajas = delDia.filter((r) => r.estado !== "confirmada").sort((a, b) => a.hora.localeCompare(b.hora)).map(item);
  return { fecha, horas, filas, sinMesa, resumen, grupos, revisar, bajas };
}

// ── Semana (AD-19) ───────────────────────────────────────────────────────────────────────────────────────

export type HorasCerradas = { id: string; texto: string; motivo?: string };
export type DiaSemana = {
  fecha: string;
  estado: "abierto" | "cerrado" | "parcial" | "no_abre";
  motivo?: string;
  horasCerradas: HorasCerradas[];
  /** Reservas confirmadas del día (para la confirmación de cierre). */
  reservas: Reserva[];
};

/** "cerrado de 18 a 19", "cerrado desde las 19", "cerrado hasta las 19". */
export function textoHorasCerradas(b: Pick<Bloqueo, "horaDesde" | "horaHasta">): string {
  if (b.horaDesde && b.horaHasta) return `cerrado de ${horaCorta(b.horaDesde)} a ${horaCorta(b.horaHasta)}`;
  if (b.horaDesde) return `cerrado desde las ${horaCorta(b.horaDesde)}`;
  return `cerrado hasta las ${horaCorta(b.horaHasta ?? "")}`;
}

/**
 * Los próximos `dias_reserva_max` días: abierto, cerrado (un bloqueo activo de día entero), parcial (horas
 * cerradas) o no abre en la planilla (sin Horarios ese día de la semana, sin interruptor).
 */
export function armarSemana(horarios: Horario[], snap: Snapshot, config: Pick<Config, "dias_reserva_max">, ahora: Date): DiaSemana[] {
  const hoy = fechaEnChalten(ahora);
  return rangoFechas(hoy, sumarDias(hoy, config.dias_reserva_max)).map((fecha) => {
    const reservas = snap.reservas.filter((r) => r.fecha === fecha && r.estado === "confirmada").sort((a, b) => a.hora.localeCompare(b.hora));
    const activos = snap.bloqueos.filter((b) => b.estado === "activo" && b.desde <= fecha && fecha <= b.hasta);
    const entero = activos.find((b) => !b.horaDesde && !b.horaHasta);
    const horasCerradas = activos.filter((b) => b.horaDesde || b.horaHasta).map((b) => ({ id: b.id, texto: textoHorasCerradas(b), motivo: b.motivo }));
    if (!horasDelDia(horarios, diaSemana(fecha)).length) return { fecha, estado: "no_abre", horasCerradas: [], reservas };
    if (entero) return { fecha, estado: "cerrado", motivo: entero.motivo, horasCerradas, reservas };
    if (horasCerradas.length) return { fecha, estado: "parcial", horasCerradas, reservas };
    return { fecha, estado: "abierto", horasCerradas: [], reservas };
  });
}

// ── Avisos ───────────────────────────────────────────────────────────────────────────────────────────────

export type Avisos = {
  mails: Reserva[];
  cerradas: Reserva[];
  revisar: ItemReserva[];
  /** `clave`: `${hoja}-${fila}-${error}`, estable para listas. */
  problemas: { texto: string; clave: string }[];
  nuevas: Reserva[];
  cancelaciones: Reserva[];
};

const DIA_MS = 24 * 60 * 60 * 1000;
const enUltimas24 = (iso: string | undefined, ahora: Date) => {
  const t = Date.parse(iso ?? "");
  return !Number.isNaN(t) && ahora.getTime() - t <= DIA_MS && t <= ahora.getTime() + 60_000;
};

/** "Mesas, fila 9: falta max_personas" y el aviso de AD-4 si `max_personas_reserva` no coincide con la mayor mesa web. */
export function textosProblemas(problemas: ProblemaFila[], mesas: Mesa[], config: Pick<Config, "max_personas_reserva">): { texto: string; clave: string }[] {
  const lista = problemas.map((p) => ({ texto: p.fila <= 1 ? `${p.hoja}, encabezado: ${p.error}` : `${p.hoja}, fila ${p.fila}: ${p.error}`, clave: `${p.hoja}-${p.fila}-${p.error}` }));
  const mayor = Math.max(0, ...mesas.filter((m) => m.activo && m.web).map((m) => m.maxPersonas));
  if (mayor && mayor !== config.max_personas_reserva) {
    lista.push({ texto: `Config: max_personas_reserva es ${config.max_personas_reserva} y la mesa web más grande es para ${mayor}`, clave: "Config-0-max_personas_reserva" });
  }
  return lista;
}

/** Las secciones de Avisos, en su orden. Todo es derivado: lo único que se escribe es "Ya le avisé". */
export function armarAvisos(snap: Snapshot & { problemas: ProblemaFila[] }, config: Pick<Config, "tolerancia_min" | "max_personas_reserva">, ahora: Date): Avisos {
  const hoy = fechaEnChalten(ahora);
  const futuras = snap.reservas.filter((r) => r.estado === "confirmada" && r.fecha >= hoy);
  return {
    mails: snap.reservas.filter((r) => r.avisoError).sort((a, b) => b.actualizadoEn.localeCompare(a.actualizadoEn)),
    cerradas: futuras.filter((r) => bloqueada(snap.bloqueos, r.fecha, r.hora)).sort((a, b) => (a.fecha + a.hora).localeCompare(b.fecha + b.hora)),
    revisar: futuras.map((r) => itemDe(r, snap, ahora, config.tolerancia_min)).filter((i) => i.conflicto),
    problemas: textosProblemas(snap.problemas, snap.mesas, config),
    nuevas: snap.reservas.filter((r) => enUltimas24(r.creadoEn, ahora)).sort((a, b) => b.creadoEn.localeCompare(a.creadoEn)),
    cancelaciones: snap.reservas.filter((r) => r.estado === "cancelada" && enUltimas24(r.actualizadoEn, ahora)).sort((a, b) => b.actualizadoEn.localeCompare(a.actualizadoEn)),
  };
}

/** El punto de la barra en Avisos: alguna de las cuatro primeras secciones tiene algo. */
export const hayAvisos = (a: Avisos) => a.mails.length + a.cerradas.length + a.revisar.length + a.problemas.length > 0;

/** ¿Algún bloqueo activo cubre la reserva? (AD-7: sin recordatorio; en Avisos con WhatsApp de día cerrado). */
export const enDiaCerrado = (r: Reserva, bloqueos: Bloqueo[]) => bloqueos.some((b) => bloqueoCubre(b, r.fecha, r.hora));
