// Identidad de filas (AD-14): una fila se ubica por `id` y una columna por su encabezado, nunca por posición.
// Funciones puras que comparten el adaptador de Sheets y el local (que guarda las hojas en memoria con la misma forma).
import { HOJAS, type NombreHoja, type Valores } from "./parsers";

type Celda = string | number | boolean;

const normal = (c: unknown) => String(c ?? "").trim().toLowerCase();

/** Columnas del modelo que faltan en el encabezado real (sin ellas no se escribe). */
export const columnasFaltantes = (hoja: NombreHoja, encabezado: unknown[]) =>
  HOJAS[hoja].filter((c) => !encabezado.some((e) => normal(e) === c));

/** La fila en el orden real de las columnas de la hoja; las columnas que la app no conoce quedan vacías. */
export const ordenarFila = (encabezado: unknown[], celdas: Record<string, Celda>): Celda[] =>
  encabezado.map((e) => celdas[normal(e)] ?? "");

/** Número de fila (1 = encabezado, como en la planilla) de la fila con ese id, o null. */
export function filaDeId(valores: Valores, id: string): number | null {
  const col = (valores[0] ?? []).findIndex((e) => normal(e) === "id");
  if (col < 0) return null;
  for (let i = 1; i < valores.length; i++) if (String(valores[i]?.[col] ?? "").trim() === id) return i + 1;
  return null;
}

/** Índice (0 = A) de una columna por su encabezado, o -1. */
export const columna = (encabezado: unknown[], nombre: string) => encabezado.findIndex((e) => normal(e) === nombre);
