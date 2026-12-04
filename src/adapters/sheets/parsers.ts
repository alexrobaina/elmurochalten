// Un único parser zod por hoja (AD-13). Las filas se leen con UNFORMATTED_VALUE: números y
// casillas llegan como number y boolean. Las columnas se ubican por encabezado, nunca por posición (AD-14).
// Las filas inválidas se saltean, se registran y quedan en `problemas` (para "Filas con problemas" del panel).
import { z } from "zod";
import type { Plato, Seccion } from "@/features/carta/tipos";
import type { FilaConfig } from "@/features/config/tipos";
import type { Horario } from "@/features/reservas/contrato";
import type { CambiosReserva } from "@/features/reservas/puerto";
import { ESTADOS_BLOQUEO, ESTADOS_RESERVA, ORIGENES, type Bloqueo, type Mesa, type ProblemaFila, type Reserva } from "@/features/reservas/tipos";
import { esFecha, esHora, fraccionAHora } from "@/lib/fechas";
import { IDIOMAS } from "@/lib/i18n";
import { log } from "@/lib/log";

export type Celda = string | number | boolean | null | undefined;
export type Valores = Celda[][];
export type Problema = ProblemaFila;
export type Lectura<T> = { filas: T[]; problemas: Problema[] };

export const HOJAS = {
  Secciones: ["id", "orden", "nombre_es", "nombre_en", "nombre_fr", "visible"],
  Carta: [
    "id",
    "seccion_id",
    "orden",
    "nombre_es",
    "nombre_en",
    "nombre_fr",
    "descripcion_es",
    "descripcion_en",
    "descripcion_fr",
    "precio",
    "foto",
    "veggie",
    "visible",
  ],
  Horarios: ["dia_semana", "hora", "activo"],
  Mesas: ["id", "nombre", "orden", "min_personas", "max_personas", "compartida", "web", "activo", "foto"],
  Config: ["clave", "valor"],
  Reservas: [
    "id",
    "fecha",
    "hora",
    "personas",
    "nombre",
    "telefono",
    "email",
    "idioma",
    "nota",
    "mesa_id",
    "compartida",
    "forzada",
    "llego_en",
    "liberada_en",
    "estado",
    "origen",
    "recordatorio_enviado",
    "aviso_error",
    "creado_en",
    "actualizado_en",
  ],
  Bloqueos: ["id", "desde", "hasta", "hora_desde", "hora_hasta", "motivo", "estado", "creado_por", "creado_en"],
} as const;

export type NombreHoja = keyof typeof HOJAS;

/** Columnas que pueden faltar: traducciones, descripciones, foto y casillas (toman su valor por defecto). */
const OPCIONALES = new Set<string>(["nombre_en", "nombre_fr", "descripcion_es", "descripcion_en", "descripcion_fr", "foto", "veggie", "visible", "activo"]);

/**
 * Columnas nuevas de Reservas (spec de reservas por mesas). Una hoja vieja a la que solo le faltan estas se lee
 * igual, pero queda en "Filas con problemas" hasta que se corra `npm run planilla -- --migrar` (AD-2).
 */
export const NUEVAS: Partial<Record<NombreHoja, readonly string[]>> = {
  Reservas: ["mesa_id", "compartida", "forzada", "llego_en", "liberada_en"],
};

const vacio = (v: unknown) => v === null || v === undefined || (typeof v === "string" && v.trim() === "");

const slug = z
  .string()
  .trim()
  .regex(/^[a-z0-9]+(?:-[a-z0-9]+)*$/, "slug: minúsculas, números y guiones");

const textoOpcional = z.preprocess((v) => (vacio(v) ? undefined : String(v).trim()), z.string().optional());
const textoObligatorio = z.preprocess((v) => (vacio(v) ? undefined : String(v).trim()), z.string());

/** Entero sin formato: 40000 o "40000". "$ 40.000" no es válido (AD-13). */
const entero = z.preprocess(
  (v) => (typeof v === "string" && /^\d+$/.test(v.trim()) ? Number(v.trim()) : v),
  z.number().int().nonnegative(),
);

/** Casilla de verificación: TRUE/FALSE. Vacía toma el valor por defecto. */
const casilla = (porDefecto: boolean) =>
  z.preprocess((v) => {
    if (vacio(v)) return porDefecto;
    if (typeof v === "string") {
      const s = v.trim().toUpperCase();
      if (s === "TRUE" || s === "VERDADERO") return true;
      if (s === "FALSE" || s === "FALSO") return false;
    }
    return v;
  }, z.boolean());

const hora = z.preprocess((v) => {
  if (typeof v === "number") return fraccionAHora(v) ?? v;
  // "9:00" → "09:00"; "19:30:00" (celda con formato de hora) → "19:30".
  if (typeof v === "string") return v.trim().replace(/^(\d):/, "0$1:").replace(/^(\d{2}:\d{2}):\d{2}$/, "$1");
  return v;
}, z.string().refine(esHora, "hora HH:mm"));

const seccionSchema = z
  .object({ id: slug, orden: entero, nombre_es: textoObligatorio, nombre_en: textoOpcional, nombre_fr: textoOpcional, visible: casilla(true) })
  .transform((s): Seccion => ({
    id: s.id,
    orden: s.orden,
    nombre: { es: s.nombre_es, en: s.nombre_en, fr: s.nombre_fr },
    visible: s.visible,
  }));

const platoSchema = z
  .object({
    id: slug,
    seccion_id: slug,
    orden: entero,
    nombre_es: textoObligatorio,
    nombre_en: textoOpcional,
    nombre_fr: textoOpcional,
    descripcion_es: textoOpcional,
    descripcion_en: textoOpcional,
    descripcion_fr: textoOpcional,
    precio: entero,
    foto: textoOpcional,
    veggie: casilla(false),
    visible: casilla(true),
  })
  .transform((p): Plato => ({
    id: p.id,
    seccionId: p.seccion_id,
    orden: p.orden,
    nombre: { es: p.nombre_es, en: p.nombre_en, fr: p.nombre_fr },
    descripcion: p.descripcion_es ? { es: p.descripcion_es, en: p.descripcion_en, fr: p.descripcion_fr } : undefined,
    precio: p.precio,
    foto: p.foto,
    veggie: p.veggie,
    visible: p.visible,
  }));

const horarioSchema = z
  .object({
    dia_semana: z.preprocess((v) => (typeof v === "string" && /^\d$/.test(v.trim()) ? Number(v) : v), z.number().int().min(1).max(7)),
    hora,
    activo: casilla(true),
  })
  .transform((h): Horario => ({ diaSemana: h.dia_semana, hora: h.hora, activo: h.activo }));

/** Texto escrito por personas que puede llegar como número (`Mesas.id` = 1). */
const id = z.preprocess((v) => (vacio(v) ? undefined : String(v).trim()), z.string().min(1).max(64));
const idOpcional = z.preprocess((v) => (vacio(v) ? undefined : String(v).trim()), z.string().optional());
const fecha = z.preprocess((v) => (typeof v === "string" ? v.trim() : v), z.string().refine(esFecha, "fecha YYYY-MM-DD"));
const horaOpcional = z.preprocess((v) => (vacio(v) ? undefined : v), hora.optional());
const conDefecto = <T extends readonly [string, ...string[]]>(valores: T, porDefecto: T[number]) =>
  z.preprocess((v) => (vacio(v) ? porDefecto : String(v).trim().toLowerCase()), z.enum(valores));

const mesaSchema = z
  .object({
    id,
    nombre: textoOpcional,
    orden: entero,
    min_personas: entero.pipe(z.number().min(1, "min_personas ≥ 1")),
    max_personas: entero,
    compartida: casilla(false),
    web: casilla(true),
    activo: casilla(true),
    foto: textoOpcional,
  })
  .refine((m) => m.min_personas <= m.max_personas, { message: "min_personas ≤ max_personas", path: ["max_personas"] })
  .refine((m) => !m.compartida || m.foto, { message: "una mesa compartida necesita foto", path: ["foto"] })
  .transform(
    (m): Mesa => ({
      id: m.id,
      nombre: m.nombre ?? `Mesa ${m.id}`,
      orden: m.orden,
      minPersonas: m.min_personas,
      maxPersonas: m.max_personas,
      compartida: m.compartida,
      web: m.web,
      activo: m.activo,
      foto: m.foto,
    }),
  );

/** Deshace el ' que celdaSegura antepone al texto libre que empieza con = + - @. */
const sinComilla = (s: string) => s.replace(/^'(?=[=+\-@])/, "");
const sinComillaOpcional = (s: string | undefined) => (s === undefined ? s : sinComilla(s));

const reservaSchema = z
  .object({
    id,
    fecha,
    hora,
    personas: entero.pipe(z.number().min(1)),
    nombre: textoObligatorio,
    telefono: textoObligatorio,
    email: textoObligatorio,
    idioma: conDefecto(IDIOMAS, "es"),
    nota: textoOpcional,
    mesa_id: idOpcional,
    compartida: casilla(false),
    forzada: casilla(false),
    llego_en: textoOpcional,
    liberada_en: textoOpcional,
    estado: conDefecto(ESTADOS_RESERVA, "confirmada"),
    origen: conDefecto(ORIGENES, "web"),
    recordatorio_enviado: textoOpcional,
    aviso_error: textoOpcional,
    creado_en: textoOpcional,
    actualizado_en: textoOpcional,
  })
  .transform(
    (r): Reserva => ({
      id: r.id,
      fecha: r.fecha,
      hora: r.hora,
      personas: r.personas,
      nombre: sinComilla(r.nombre),
      telefono: r.telefono,
      email: sinComilla(r.email),
      idioma: r.idioma,
      nota: sinComillaOpcional(r.nota),
      mesaId: r.mesa_id ?? "",
      compartida: r.compartida,
      forzada: r.forzada,
      llegoEn: r.llego_en,
      liberadaEn: r.liberada_en,
      estado: r.estado,
      origen: r.origen,
      recordatorioEnviado: r.recordatorio_enviado,
      avisoError: sinComillaOpcional(r.aviso_error),
      creadoEn: r.creado_en ?? "",
      actualizadoEn: r.actualizado_en ?? "",
    }),
  );

const bloqueoSchema = z
  .object({
    id,
    desde: fecha,
    hasta: fecha,
    hora_desde: horaOpcional,
    hora_hasta: horaOpcional,
    motivo: textoOpcional,
    estado: conDefecto(ESTADOS_BLOQUEO, "activo"),
    creado_por: textoOpcional,
    creado_en: textoOpcional,
  })
  .refine((b) => b.desde <= b.hasta, { message: "desde ≤ hasta", path: ["hasta"] })
  .refine((b) => !b.hora_desde || !b.hora_hasta || b.hora_desde < b.hora_hasta, { message: "hora_desde < hora_hasta", path: ["hora_hasta"] })
  .transform(
    (b): Bloqueo => ({
      id: b.id,
      desde: b.desde,
      hasta: b.hasta,
      horaDesde: b.hora_desde,
      horaHasta: b.hora_hasta,
      motivo: sinComillaOpcional(b.motivo),
      estado: b.estado,
      creadoPor: b.creado_por,
      creadoEn: b.creado_en,
    }),
  );

const configSchema = z.object({
  clave: z.string().trim().min(1),
  valor: z.preprocess((v) => (vacio(v) ? "" : String(v)), z.string()),
}) satisfies z.ZodType<FilaConfig>;

/**
 * Encabezado + filas → objetos por nombre de columna. Se ignoran las filas vacías y las de la plantilla que
 * solo tienen casillas sin datos (sus únicos valores son booleanos).
 */
export function filasAObjetos(valores: Valores): { fila: number; datos: Record<string, Celda> }[] {
  const [encabezado = [], ...filas] = valores;
  const columnas = encabezado.map((c) => String(c ?? "").trim().toLowerCase());
  return filas
    .map((f, i) => ({ fila: i + 2, f }))
    .filter(({ f }) => f.some((c) => !vacio(c) && typeof c !== "boolean"))
    .map(({ fila, f }) => ({ fila, datos: Object.fromEntries(columnas.map((c, j) => [c, f[j]]).filter(([c]) => c)) }));
}

function parsear<T>(hoja: NombreHoja, valores: Valores, schema: z.ZodType<T>, unicoPor?: (x: T) => string): Lectura<T> {
  const filas: T[] = [];
  const problemas: Problema[] = [];
  const vistos = new Set<string>();
  const faltantes = HOJAS[hoja].filter((c) => !(valores[0] ?? []).some((e) => String(e ?? "").trim().toLowerCase() === c));
  const nuevas = NUEVAS[hoja] ?? [];
  const obligatorias = faltantes.filter((c) => !OPCIONALES.has(c) && !nuevas.includes(c));
  if (obligatorias.length) {
    const p = { hoja, fila: 1, error: `faltan columnas: ${obligatorias.join(", ")}` };
    log({ evento: "sheets_hoja_invalida", ...p });
    return { filas, problemas: [p] };
  }
  const sinMigrar = faltantes.filter((c) => nuevas.includes(c));
  if (sinMigrar.length) problemas.push({ hoja, fila: 1, error: `faltan columnas nuevas: ${sinMigrar.join(", ")} (correr npm run planilla -- --migrar)` });
  for (const { fila, datos } of filasAObjetos(valores)) {
    const r = schema.safeParse(datos);
    if (!r.success) {
      const error = r.error.issues.map((i) => `${i.path.join(".") || "fila"}: ${i.message}`).join("; ");
      problemas.push({ hoja, fila, error });
      continue;
    }
    const clave = unicoPor?.(r.data);
    if (clave !== undefined) {
      if (vistos.has(clave)) {
        problemas.push({ hoja, fila, error: `id repetido: ${clave}` });
        continue;
      }
      vistos.add(clave);
    }
    filas.push(r.data);
  }
  for (const p of problemas) log({ evento: "sheets_fila_invalida", ...p });
  return { filas, problemas };
}

export const parsearSecciones = (v: Valores) => parsear("Secciones", v, seccionSchema, (s) => s.id);
export const parsearCarta = (v: Valores) => parsear("Carta", v, platoSchema, (p) => p.id);
export const parsearHorarios = (v: Valores) => parsear("Horarios", v, horarioSchema);
export const parsearConfig = (v: Valores) => parsear("Config", v, configSchema, (c) => c.clave);
export const parsearMesas = (v: Valores) => parsear("Mesas", v, mesaSchema, (m) => m.id);
export const parsearReservas = (v: Valores) => parsear("Reservas", v, reservaSchema, (r) => r.id);
export const parsearBloqueos = (v: Valores) => parsear("Bloqueos", v, bloqueoSchema, (b) => b.id);

/**
 * Texto libre para escribir con RAW (AD-13): lo que empieza con = + - @ lleva un ' adelante para que Sheets
 * nunca lo tome como fórmula. Fechas, horas, teléfonos e ids van como texto en columnas con formato texto.
 */
export function celdaSegura(v: string | number | boolean | undefined | null): string | number | boolean {
  if (v === undefined || v === null) return "";
  if (typeof v !== "string") return v;
  return /^[=+\-@]/.test(v) ? `'${v}` : v;
}

/** Una Reserva en celdas, por nombre de columna (el adaptador las ordena según el encabezado real). */
export function reservaACeldas(r: Reserva): Record<(typeof HOJAS)["Reservas"][number], string | number | boolean> {
  return {
    id: r.id,
    fecha: r.fecha,
    hora: r.hora,
    personas: r.personas,
    nombre: celdaSegura(r.nombre),
    // E.164 validado: no es texto libre (y la columna tiene formato texto).
    telefono: r.telefono,
    email: celdaSegura(r.email),
    idioma: r.idioma,
    nota: celdaSegura(r.nota),
    mesa_id: r.mesaId,
    compartida: r.compartida,
    forzada: r.forzada,
    llego_en: r.llegoEn ?? "",
    liberada_en: r.liberadaEn ?? "",
    estado: r.estado,
    origen: r.origen,
    recordatorio_enviado: r.recordatorioEnviado ?? "",
    aviso_error: celdaSegura(r.avisoError),
    creado_en: r.creadoEn,
    actualizado_en: r.actualizadoEn,
  };
}

/** Columna de Reservas de cada campo que se puede cambiar. */
export const COLUMNA_RESERVA = {
  estado: "estado",
  avisoError: "aviso_error",
  actualizadoEn: "actualizado_en",
  fecha: "fecha",
  hora: "hora",
  personas: "personas",
  nombre: "nombre",
  telefono: "telefono",
  email: "email",
  nota: "nota",
  mesaId: "mesa_id",
  compartida: "compartida",
  forzada: "forzada",
  llegoEn: "llego_en",
  liberadaEn: "liberada_en",
  recordatorioEnviado: "recordatorio_enviado",
} as const satisfies Record<keyof CambiosReserva, (typeof HOJAS)["Reservas"][number]>;

/**
 * Texto libre de Reservas: lo escribe una persona y puede empezar con = + - @, así que pasa por celdaSegura
 * (AD-13). El resto (fecha, hora, teléfono E.164, ids, timestamps, casillas, enteros) es estructurado y va tal
 * cual: un `'` adelante rompería, por ejemplo, el `+54…` del teléfono.
 */
const TEXTO_LIBRE_RESERVA = new Set<keyof CambiosReserva>(["nombre", "email", "nota", "avisoError"]);

/** Los cambios de una reserva como celdas por nombre de columna. `undefined` y `""` vacían la celda. */
export function cambiosACeldas(cambios: CambiosReserva): Record<string, string | number | boolean> {
  const celdas: Record<string, string | number | boolean> = {};
  for (const [campo, valor] of Object.entries(cambios) as [keyof CambiosReserva, string | number | boolean | undefined][]) {
    const columna = COLUMNA_RESERVA[campo];
    if (!columna) continue;
    celdas[columna] = TEXTO_LIBRE_RESERVA.has(campo) ? celdaSegura(valor as string | undefined) : (valor ?? "");
  }
  return celdas;
}

/** Un Bloqueo en celdas, por nombre de columna. `motivo` es texto libre. */
export function bloqueoACeldas(b: Bloqueo): Record<(typeof HOJAS)["Bloqueos"][number], string> {
  return {
    id: b.id,
    desde: b.desde,
    hasta: b.hasta,
    hora_desde: b.horaDesde ?? "",
    hora_hasta: b.horaHasta ?? "",
    motivo: String(celdaSegura(b.motivo)),
    estado: b.estado,
    creado_por: b.creadoPor ?? "",
    creado_en: b.creadoEn ?? "",
  };
}
