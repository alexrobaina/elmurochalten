// Identidad de filas (AD-14): una fila se ubica por `id` y una columna por su encabezado, nunca por posición.
// Funciones puras que comparten el adaptador de Sheets y el local (que guarda las hojas en memoria con la misma forma).
import { SHEETS, type SheetName, type SheetValues } from "./parsers";

type Cell = string | number | boolean;

const normal = (c: unknown) => String(c ?? "").trim().toLowerCase();

/** Columnas del modelo que faltan en el encabezado real (sin ellas no se escribe). */
export const missingColumns = (sheet: SheetName, header: unknown[]) =>
  SHEETS[sheet].filter((c) => !header.some((e) => normal(e) === c));

/** La fila en el orden real de las columnas de la hoja; las columnas que la app no conoce quedan vacías. */
export const orderRow = (header: unknown[], cells: Record<string, Cell>): Cell[] =>
  header.map((e) => cells[normal(e)] ?? "");

/** Número de fila (1 = encabezado, como en la planilla) de la fila con ese id, o null. */
export function rowOfId(values: SheetValues, id: string): number | null {
  const col = (values[0] ?? []).findIndex((e) => normal(e) === "id");
  if (col < 0) return null;
  for (let i = 1; i < values.length; i++) if (String(values[i]?.[col] ?? "").trim() === id) return i + 1;
  return null;
}

/** Índice (0 = A) de una columna por su encabezado, o -1. */
export const column = (header: unknown[], name: string) => header.findIndex((e) => normal(e) === name);
