"use server";
// Server actions del panel (AD-3, AD-8, AD-10). Cada una verifica la sesión y la lista de mails, llama a una
// escritura de features/reservas (bajo el candado) y, si escribió, vence `hoja:reservas` y `hoja:bloqueos` con
// updateTag: el widget de la web y el otro celular ven el cambio en su próxima carga.
import { refresh, updateTag } from "next/cache";
import { z } from "zod";
import {
  abrirDia,
  anularBloqueo,
  cambiarEstado,
  cerrarDia,
  crearBloqueo,
  crearReservaPanel,
  liberarMesa,
  marcarLlegada,
  modificarReserva,
  resolverAviso,
  type BloqueoNuevo,
  type CambiosPanel,
  type CodigoPanel,
  type DetallePanel,
  type EleccionMesa,
  type EstadoPanel,
  type ResultadoPanel,
} from "@/features/reservas/panel";
import type { DepsReservas } from "@/features/reservas/servicio";
import { normalizarTelefono } from "@/features/reservas/validacion";
import { esFecha, esHora } from "@/lib/fechas";
import { IDIOMAS } from "@/lib/i18n";
import { log } from "@/lib/log";
import { depsPanel } from "@/lib/panel/datos";
import { sesionAccion } from "@/lib/panel/sesion";
import { TAGS } from "@/lib/tags";

export type CodigoAccion = CodigoPanel | "sesion_vencida";
export type RespuestaPanel<T> = { ok: true; data: T } | { ok: false; error: CodigoAccion; detalle?: DetallePanel };

/** Lo que cambió se ve en la próxima carga (AD-10). Fuera de Next (tests) no hace nada. */
function vencer(tags: string[]) {
  for (const t of tags) {
    try {
      updateTag(t);
    } catch (error) {
      log({ evento: "update_tag_fallido", error });
    }
  }
}

async function conSesion<T>(fn: (email: string, deps: DepsReservas) => Promise<ResultadoPanel<T>>): Promise<RespuestaPanel<T>> {
  const s = await sesionAccion();
  // Sesión vencida: la acción no se aplica. Config caída: banda de error, nunca "sin acceso".
  if (s.estado === "sin_sesion" || s.estado === "sin_acceso") return { ok: false, error: "sesion_vencida" };
  if (s.estado === "config_caida") return { ok: false, error: "servicio_no_disponible" };
  const deps = await depsPanel();
  if (!deps) return { ok: false, error: "servicio_no_disponible" };
  const r = await fn(s.email, deps);
  if (r.ok) vencer([TAGS.reservas, TAGS.bloqueos]);
  return r;
}

const textoLimpio = (max: number) => z.string().trim().min(1).max(max);
const opcional = (max: number) =>
  z
    .string()
    .trim()
    .max(max)
    .optional()
    .transform((v) => v ?? "");

const reservaSchema = z.object({
  fecha: z.string().refine(esFecha),
  hora: z.string().refine(esHora),
  personas: z.coerce.number().int().min(1).max(200),
  nombre: textoLimpio(80),
  // El equipo carga números de todo el mundo: con + y código de país, o argentinos sin él.
  telefono: z.string().transform((v, ctx) => normalizarTelefono(v, "es") ?? (ctx.addIssue({ code: "custom", message: "telefono" }), z.NEVER)),
  email: z.string().trim().pipe(z.email().max(120)),
  nota: opcional(500),
});

const eleccionSchema = z.object({
  mesaIds: z.array(z.string().trim().min(1).max(64)).max(12).optional(),
  forzar: z.boolean().optional(),
});

function invalidos(error: z.ZodError) {
  return { ok: false as const, error: "datos_invalidos" as const, detalle: { campos: [...new Set(error.issues.map((i) => String(i.path[0])))] } };
}

const INVALIDOS = { ok: false as const, error: "datos_invalidos" as const };
/** Las acciones reciben lo que mande el navegador: ids de texto cortos, booleanos de verdad, motivo de texto. */
const esId = (v: unknown): v is string => typeof v === "string" && v.length > 0 && v.length <= 64;
const motivoValido = (v: unknown): v is string | undefined => v === undefined || v === null || (typeof v === "string" && v.length <= 120);

export type DatosReserva = { fecha: string; hora: string; personas: number | string; nombre: string; telefono: string; email: string; nota?: string };

/** Nueva: la `clave` (ULID del formulario) hace que un doble toque sea una sola reserva y un solo mail. */
export async function accionNueva(datos: DatosReserva & { clave: string; idioma: string } & EleccionMesa) {
  const v = reservaSchema
    .extend({ clave: z.string().regex(/^[0-9A-HJKMNP-TV-Z]{26}$/), idioma: z.enum(IDIOMAS) })
    .merge(eleccionSchema)
    .safeParse(datos);
  if (!v.success) return invalidos(v.error);
  return conSesion((_, deps) => crearReservaPanel({ ...v.data, nota: v.data.nota || undefined }, deps));
}

/** Editar (sin idioma) y Cambiar mesa. */
export async function accionEditar(id: string, datos: Partial<DatosReserva> & EleccionMesa) {
  if (!esId(id)) return INVALIDOS;
  const v = reservaSchema.partial().merge(eleccionSchema).safeParse(datos);
  if (!v.success) return invalidos(v.error);
  const cambios: CambiosPanel = v.data;
  return conSesion((_, deps) => modificarReserva(id, cambios, deps));
}

export async function accionEstado(id: string, estado: EstadoPanel, eleccion: EleccionMesa = {}) {
  if (!esId(id) || !["confirmada", "cancelada", "no_vino"].includes(estado)) return { ok: false as const, error: "datos_invalidos" as const };
  const e = eleccionSchema.safeParse(eleccion);
  if (!e.success) return invalidos(e.error);
  return conSesion((_, deps) => cambiarEstado(id, estado, e.data, deps));
}

export async function accionLlegada(id: string, deshacer: boolean) {
  if (!esId(id) || typeof deshacer !== "boolean") return INVALIDOS;
  return conSesion((_, deps) => marcarLlegada(id, { deshacer }, deps));
}

export async function accionLiberar(id: string, deshacer: boolean) {
  if (!esId(id) || typeof deshacer !== "boolean") return INVALIDOS;
  return conSesion((_, deps) => liberarMesa(id, { deshacer }, deps));
}

export async function accionYaAvise(id: string) {
  if (!esId(id)) return INVALIDOS;
  return conSesion((_, deps) => resolverAviso(id, deps));
}

export async function accionCerrarDia(fecha: string, motivo?: string) {
  if (typeof fecha !== "string" || !esFecha(fecha) || !motivoValido(motivo)) return INVALIDOS;
  return conSesion((email, deps) => cerrarDia(fecha, motivo || undefined, email, deps));
}

export async function accionAbrirDia(fecha: string) {
  if (typeof fecha !== "string" || !esFecha(fecha)) return INVALIDOS;
  return conSesion((email, deps) => abrirDia(fecha, email, deps));
}

export async function accionCerrar(entrada: BloqueoNuevo) {
  if (!entrada || typeof entrada !== "object" || !motivoValido(entrada.motivo)) return INVALIDOS;
  const texto = (v: unknown) => (typeof v === "string" && v.length <= 10 ? v : undefined);
  const b: BloqueoNuevo = {
    desde: texto(entrada.desde) ?? "",
    hasta: texto(entrada.hasta) ?? "",
    horaDesde: texto(entrada.horaDesde),
    horaHasta: texto(entrada.horaHasta),
    motivo: entrada.motivo || undefined,
  };
  return conSesion((email, deps) => crearBloqueo(b, email, deps));
}

export async function accionAbrirHoras(id: string) {
  if (!esId(id)) return INVALIDOS;
  return conSesion((_, deps) => anularBloqueo(id, deps));
}

/** "Actualizar datos": vence todas las hojas y vuelve a leer. */
export async function accionActualizar(): Promise<RespuestaPanel<{ hora: string }>> {
  const s = await sesionAccion();
  if (s.estado === "sin_sesion" || s.estado === "sin_acceso") return { ok: false, error: "sesion_vencida" };
  vencer(Object.values(TAGS));
  try {
    refresh();
  } catch {}
  return { ok: true, data: { hora: new Date().toISOString() } };
}

/**
 * El refresco de cada 60 s y al volver a la pestaña. Pasa por una acción (y no por router.refresh) para renovar
 * la cookie de sesión si le quedan menos de 15 días: las páginas no pueden escribir cookies.
 */
export async function accionRefrescar(): Promise<{ ok: boolean; sesion: boolean }> {
  const s = await sesionAccion();
  if (s.estado === "sin_sesion" || s.estado === "sin_acceso") return { ok: false, sesion: false };
  try {
    refresh();
  } catch {}
  return { ok: true, sesion: true };
}
