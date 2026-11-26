"use server";
// Server action del widget de reservas (AD-15). Funciona sin JS.
// Mientras no exista el servicio de reservas (spec de reservas: candado, escritura, mails),
// valida la entrada y responde `servicio_no_disponible` con un link de WhatsApp con la reserva escrita.
// Pendiente del spec de reservas: crearReserva con candado y límite de 5 intentos por IP cada 10 min (Upstash).
import { ulid } from "ulid";
import { getConfig } from "@/features/config/servicio";
import { CONFIG_POR_DEFECTO } from "@/features/config/tipos";
import { consultarDisponibilidad, type EstadoReserva, type ResumenReserva } from "@/features/reservas/contrato";
import { validarEntrada } from "@/features/reservas/validacion";
import { linkGrupoWhatsapp, linkReservaWhatsapp } from "@/features/reservas/whatsapp";
import { getRepos } from "@/lib/container";
import { esIdioma } from "@/lib/i18n";
import { log } from "@/lib/log";

const CAMPOS = ["fecha", "hora", "personas", "nombre", "telefono", "email", "nota"] as const;

export async function reservar(_previo: EstadoReserva, form: FormData): Promise<EstadoReserva> {
  const leer = (k: string) => {
    const v = form.get(k);
    return typeof v === "string" ? v : "";
  };
  const valores = Object.fromEntries(CAMPOS.map((k) => [k, leer(k).slice(0, 500)]));
  const idioma = esIdioma(leer("idioma")) ? (leer("idioma") as "es" | "en" | "fr") : "es";

  // Honeypot: las personas no ven este campo.
  if (leer("sitio_web")) {
    log({ evento: "reserva_honeypot" });
    return { estado: "error", error: "datos_invalidos" };
  }

  const v = validarEntrada({ ...valores, idioma, clave: leer("clave") || ulid(), nota: valores.nota || undefined });
  if (!v.ok) return { estado: "error", error: "datos_invalidos", campos: v.campos, valores };
  const entrada = v.data;
  const reserva: ResumenReserva = {
    fecha: entrada.fecha,
    hora: entrada.hora,
    personas: entrada.personas,
    nombre: entrada.nombre,
    nota: entrada.nota,
  };

  const porWhatsapp = (numero: string): EstadoReserva => ({
    estado: "error",
    error: "servicio_no_disponible",
    reserva,
    whatsapp: linkReservaWhatsapp(numero, reserva, idioma),
  });

  // Si la planilla no responde (por ejemplo, una instancia sin caché previa), el cliente igual tiene salida (AD-18).
  let lectura;
  try {
    const repos = await getRepos();
    lectura = await Promise.all([getConfig(repos.config), repos.horarios.leerHorarios()]);
  } catch (error) {
    log({ evento: "reserva_lectura_fallida", reservaId: entrada.clave, error });
    return porWhatsapp(CONFIG_POR_DEFECTO.whatsapp);
  }
  const [{ config, disponible }, horarios] = lectura;

  if (!disponible || !horarios.ok) {
    log({ evento: "reserva_sin_planilla", reservaId: entrada.clave });
    return porWhatsapp(config.whatsapp);
  }

  const d = consultarDisponibilidad(entrada.fecha, entrada.personas, { horarios: horarios.data, config, ahora: new Date() });
  if (!d.ok) {
    if (d.error === "grupo_grande")
      return { estado: "error", error: "grupo_grande", whatsapp: linkGrupoWhatsapp(config.whatsapp, config.max_personas_reserva, idioma), valores };
    return { estado: "error", error: d.error, valores };
  }
  if (!d.data.includes(entrada.hora)) return { estado: "error", error: "fuera_de_ventana", valores };

  // crearReserva(entrada) llega con el spec de reservas.
  log({ evento: "reserva_sin_servicio", reservaId: entrada.clave });
  return porWhatsapp(config.whatsapp);
}
