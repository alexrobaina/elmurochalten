// Datos de prueba de reservas: las mesas, horarios y config de spreadsheet.json (datos de lanzamiento).
import planilla from "@/adapters/local/spreadsheet.json";
import { parsearConfig, parsearHorarios, parsearMesas, type Valores } from "@/adapters/sheets/parsers";
import { armarConfig } from "@/features/config/service";
import type { Bloqueo, Mesa, Reserva } from "./types";

const hojas = planilla as unknown as Record<string, Valores>;
export const MESAS = parsearMesas(hojas.Mesas).filas;
export const HORARIOS = parsearHorarios(hojas.Horarios).filas;
export const CONFIG = armarConfig(parsearConfig(hojas.Config).filas);

/** Una mesa larga compartida de 8 lugares, que admite de 1 a 4 por reserva web. */
export const COMPARTIDA: Mesa = { id: "9", nombre: "Mesa larga", orden: 9, minPersonas: 1, maxPersonas: 8, compartida: true, web: true, activo: true, foto: "salon" };

let n = 0;
export function reserva(p: Partial<Reserva> = {}): Reserva {
  n += 1;
  return {
    id: `R${String(n).padStart(25, "0")}`,
    fecha: "2026-11-27",
    hora: "20:00",
    personas: 2,
    nombre: "Dupont",
    telefono: "+33612345678",
    email: "dupont@example.com",
    idioma: "fr",
    mesaId: "1",
    compartida: false,
    forzada: false,
    estado: "confirmada",
    origen: "web",
    creadoEn: "2026-11-25T12:00:00.000Z",
    actualizadoEn: "2026-11-25T12:00:00.000Z",
    ...p,
  };
}

export const bloqueo = (b: Partial<Bloqueo>): Bloqueo => ({ id: "B1", desde: "2026-11-27", hasta: "2026-11-27", estado: "activo", ...b });
