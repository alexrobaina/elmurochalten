// Un único parser zod por hoja (AD-13). Las filas se leen con UNFORMATTED_VALUE: números y
// casillas llegan como number y boolean. Las columnas se ubican por encabezado, nunca por posición (AD-14).
// Las filas inválidas se saltean, se registran y quedan en `problemas` (para "Filas con problemas" del panel).
import { z } from "zod";
import type { Plato, Seccion } from "@/features/carta/tipos";
import type { FilaConfig } from "@/features/config/tipos";
import type { Horario } from "@/features/reservas/contrato";
import { esHora, fraccionAHora } from "@/lib/fechas";
import { log } from "@/lib/log";

export type Celda = string | number | boolean | null | undefined;
export type Valores = Celda[][];
export type Problema = { hoja: string; fila: number; error: string };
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
  const obligatorias = faltantes.filter((c) => !OPCIONALES.has(c));
  if (obligatorias.length) {
    const p = { hoja, fila: 1, error: `faltan columnas: ${obligatorias.join(", ")}` };
    log({ evento: "sheets_hoja_invalida", ...p });
    return { filas, problemas: [p] };
  }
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
