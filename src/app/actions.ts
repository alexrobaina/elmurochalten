"use server";
// Server actions de reservas (AD-15, AD-5). Funcionan sin JS.
// `reservar`: valida, aplica el honeypot y el límite por IP, y llama a crearReserva (candado, planilla, mail).
// `cancelar`: el POST de la página de la reserva.
import { updateTag } from "next/cache";
import { headers } from "next/headers";
import { ulid } from "ulid";
import { getConfig } from "@/features/config/service";
import { CONFIG_POR_DEFECTO, type Config } from "@/features/config/types";
import type { EstadoReserva, ResumenReserva } from "@/features/bookings/contract";
import { cancelarReserva, crearReserva, type DepsReservas, type ErrorCancelacion } from "@/features/bookings/service";
import { validarEntrada } from "@/features/bookings/validation";
import { linkGrupoWhatsapp, linkReservaWhatsapp } from "@/features/bookings/whatsapp";
import { urlFotoMesa } from "@/content/images";
import { getRepos, getServiciosReserva } from "@/lib/container";
import { esIdioma, type Idioma } from "@/lib/i18n";
import { log } from "@/lib/log";
import { TAGS } from "@/lib/tags";
import { conUrlsDeFoto } from "@/lib/availability";

const CAMPOS = ["fecha", "hora", "personas", "nombre", "telefono", "email", "nota", "acepta_compartida"] as const;

/** Límite de AD-15: 5 intentos por IP cada 10 minutos. */
const INTENTOS_POR_IP = 5;
const VENTANA_IP_SEG = 600;

/** Lo que cambió en Reservas se ve en la próxima carga (AD-10). Fuera de Next (tests) no hace nada. */
function refrescarReservas() {
  try {
    updateTag(TAGS.reservas);
  } catch (error) {
    log({ evento: "update_tag_fallido", error });
  }
}

async function ipDelCliente(): Promise<string> {
  try {
    const h = await headers();
    return h.get("x-forwarded-for")?.split(",")[0]?.trim() || h.get("x-real-ip") || "desconocida";
  } catch {
    return "desconocida";
  }
}

async function leerConfig(): Promise<Config> {
  try {
    return (await getConfig((await getRepos()).config)).config;
  } catch {
    return { ...CONFIG_POR_DEFECTO };
  }
}

async function servicios(): Promise<DepsReservas | null> {
  try {
    return await getServiciosReserva();
  } catch (error) {
    log({ evento: "reserva_sin_servicios", error });
    return null;
  }
}

export async function reservar(_previo: EstadoReserva, form: FormData): Promise<EstadoReserva> {
  const leer = (k: string) => {
    const v = form.get(k);
    return typeof v === "string" ? v : "";
  };
  const valores = Object.fromEntries(CAMPOS.map((k) => [k, leer(k).slice(0, 500)]));
  const idioma: Idioma = esIdioma(leer("idioma")) ? (leer("idioma") as Idioma) : "es";

  // Honeypot: las personas no ven este campo.
  if (leer("sitio_web")) {
    log({ evento: "reserva_honeypot" });
    return { estado: "error", error: "datos_invalidos" };
  }

  const v = validarEntrada({ ...valores, idioma, clave: leer("clave") || ulid(), nota: valores.nota || undefined });
  if (!v.ok) return { estado: "error", error: "datos_invalidos", campos: v.campos, valores };
  const entrada = v.data;
  const reserva: ResumenReserva = { fecha: entrada.fecha, hora: entrada.hora, personas: entrada.personas, nombre: entrada.nombre, nota: entrada.nota };
  const porWhatsapp = (error: "servicio_no_disponible" | "ocupado_reintentar", numero: string): EstadoReserva => ({
    estado: "error",
    error,
    reserva,
    valores,
    whatsapp: linkReservaWhatsapp(numero, reserva, idioma),
  });

  const deps = await servicios();
  if (!deps) return porWhatsapp("servicio_no_disponible", (await leerConfig()).whatsapp);

  // Límite por IP (AD-15): devuelve el mismo código que "mucha gente a la vez" (EXPERIENCE.md).
  try {
    const intentos = await deps.candado.contar(`limite:${deps.entorno}:reservas:${await ipDelCliente()}`, VENTANA_IP_SEG);
    if (intentos > INTENTOS_POR_IP) {
      log({ evento: "reserva_limite_ip", reservaId: entrada.clave });
      return porWhatsapp("ocupado_reintentar", (await leerConfig()).whatsapp);
    }
  } catch (error) {
    log({ evento: "reserva_limite_no_disponible", error });
  }

  // Candado ocupado: un reintento automático con la misma clave; si vuelve a fallar, WhatsApp.
  let r = await crearReserva(entrada, deps);
  if (!r.ok && r.error === "ocupado_reintentar") r = await crearReserva(entrada, deps);

  if (r.ok) {
    refrescarReservas();
    const { reserva: fila, compartida, foto, linkCancelacion } = r.data;
    return {
      estado: "confirmada",
      reserva: {
        id: fila.id,
        fecha: fila.fecha,
        hora: fila.hora,
        personas: fila.personas,
        nombre: fila.nombre,
        email: fila.email,
        idioma: fila.idioma,
        compartida,
        foto: urlFotoMesa(foto),
        linkCancelacion,
      },
    };
  }

  const config = await leerConfig();
  switch (r.error) {
    case "servicio_no_disponible":
    case "ocupado_reintentar":
      return porWhatsapp(r.error, config.whatsapp);
    case "grupo_grande":
      return {
        estado: "error",
        error: "grupo_grande",
        valores,
        reserva,
        whatsapp:
          entrada.personas > config.max_personas_reserva
            ? linkGrupoWhatsapp(config.whatsapp, config.max_personas_reserva, idioma)
            : linkReservaWhatsapp(config.whatsapp, reserva, idioma),
      };
    case "sin_cupo":
    case "fuera_de_ventana":
    case "solo_compartida":
      // La caché de la página quedó atrás: se vence, y el widget ya usa la ventana leída bajo el candado.
      refrescarReservas();
      return {
        estado: "error",
        error: r.error,
        valores,
        ...(r.ventana ? { ventana: conUrlsDeFoto(r.ventana) } : {}),
        ...(r.foto ? { foto: urlFotoMesa(r.foto) } : {}),
      };
    default:
      return { estado: "error", error: r.error, valores };
  }
}

export type EstadoCancelacion = { estado: "inicial" } | { estado: "cancelada" } | { estado: "error"; error: ErrorCancelacion };

/** El POST de la página de la reserva: cancela con un toque (AD-5). Con el candado ocupado, un reintento. */
export async function cancelar(_previo: EstadoCancelacion, form: FormData): Promise<EstadoCancelacion> {
  const id = String(form.get("id") ?? "");
  const firma = String(form.get("f") ?? "");
  const deps = await servicios();
  if (!deps) return { estado: "error", error: "servicio_no_disponible" };
  let r = await cancelarReserva(id, firma, deps);
  if (!r.ok && r.error === "ocupado_reintentar") r = await cancelarReserva(id, firma, deps);
  if (!r.ok) return { estado: "error", error: r.error };
  refrescarReservas();
  return { estado: "cancelada" };
}
