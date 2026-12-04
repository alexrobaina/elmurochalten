// Sesión del panel en el servidor (AD-8): cada página y cada server action la verifican, y la lista de mails se
// revisa en cada pedido. Nunca en el layout (con cacheComponents, lo que lee cookies() va dentro de <Suspense>).
import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { connection } from "next/server";
import { getConfig } from "@/features/config/servicio";
import { firmarSesion, hayQueRenovar, listaPanel, nuevaSesion, tieneAcceso, verificarSesion, DURACION_SESION_MS, type Sesion } from "@/features/panel/sesion";
import { getRepos } from "@/lib/container";
import { env, esLocalSinHost, mailsAdmin } from "@/lib/env";
import { log } from "@/lib/log";

/** Solo en una máquina de desarrollo: la cookie no puede llevar Secure ni `__Host-` sobre http://localhost. */
const SECRETO_LOCAL = "solo-desarrollo-local-panel-no-usar-en-produccion";
/** Mail del login simulado (DATA_SOURCE=local, sin host): siempre tiene acceso en desarrollo. */
export const MAIL_SIMULADO = "equipo@elmuro.local";

export function nombresCookie() {
  const local = esLocalSinHost(env());
  return { sesion: local ? "panel_sesion" : "__Host-panel_sesion", temporal: local ? "panel_login" : "__Host-panel_login" };
}

export function secretoPanel(): string {
  const e = env();
  if (e.PANEL_SECRET) return e.PANEL_SECRET;
  // El secreto público solo en una máquina de desarrollo: en cualquier host (también un preview local) falta.
  if (esLocalSinHost(e)) return SECRETO_LOCAL;
  throw new Error("falta PANEL_SECRET");
}

/** httpOnly, SameSite=Lax y, fuera de desarrollo, Secure (con prefijo `__Host-`, Path=/ y sin Domain). */
export const opcionesCookie = (maxAgeSeg: number) =>
  ({ httpOnly: true, sameSite: "lax", secure: !esLocalSinHost(env()), path: "/", maxAge: maxAgeSeg }) as const;

/** El login simulado existe solo con datos de ejemplo en una máquina de desarrollo y sin cliente OAuth. */
export const loginSimulado = () => esLocalSinHost(env()) && !env().GOOGLE_OAUTH_CLIENT_ID;

export type EstadoSesion =
  | { estado: "ok"; email: string; sesion: Sesion }
  | { estado: "sin_sesion" }
  | { estado: "sin_acceso"; email: string }
  /** Config no respondió: se muestra la banda de error, nunca "sin acceso". */
  | { estado: "config_caida"; email: string };

/** ¿Este mail entra? `panel_emails` (Config) + `PANEL_EMAILS_ADMIN` (env), revisado en cada pedido. */
export async function revisarAcceso(email: string): Promise<"ok" | "sin_acceso" | "config_caida"> {
  const e = env();
  const admin = mailsAdmin(e);
  if (esLocalSinHost(e)) admin.push(MAIL_SIMULADO);
  if (tieneAcceso(email, listaPanel([], admin))) return "ok";
  try {
    const { config, disponible } = await getConfig((await getRepos()).config);
    if (!disponible) return "config_caida";
    return tieneAcceso(email, listaPanel(config.panel_emails, admin)) ? "ok" : "sin_acceso";
  } catch (error) {
    log({ evento: "panel_config_caida", error });
    return "config_caida";
  }
}

export async function leerSesion(): Promise<EstadoSesion> {
  // La sesión se valida contra la hora del pedido: nunca entra en un prerender.
  await connection();
  const valor = (await cookies()).get(nombresCookie().sesion)?.value;
  const sesion = verificarSesion(valor, secretoPanel(), Date.now());
  if (!sesion) return { estado: "sin_sesion" };
  const acceso = await revisarAcceso(sesion.email);
  return acceso === "ok" ? { estado: "ok", email: sesion.email, sesion } : { estado: acceso, email: sesion.email };
}

/** Escribe la cookie de sesión (en un route handler o una server action). */
export async function guardarSesion(s: Sesion) {
  (await cookies()).set(nombresCookie().sesion, firmarSesion(s, secretoPanel()), opcionesCookie(Math.floor(DURACION_SESION_MS / 1000)));
}

export async function crearSesion(email: string) {
  await guardarSesion(nuevaSesion(email, Date.now()));
}

/**
 * Para las páginas: sin sesión, a Entrar con la vuelta a esta pantalla; sin acceso, a Entrar con el aviso.
 * Si Config no responde, devuelve `config_caida` y la página muestra la banda de error.
 */
export async function requerirSesion(ruta: string): Promise<{ email: string; configCaida: false } | { email: string; configCaida: true }> {
  const s = await leerSesion();
  if (s.estado === "sin_sesion") redirect(`/panel/entrar?vuelta=${encodeURIComponent(ruta)}`);
  if (s.estado === "sin_acceso") redirect("/panel/entrar?error=acceso");
  return { email: s.email, configCaida: s.estado === "config_caida" };
}

/**
 * Para las server actions: verifica la sesión y la lista, y renueva la cookie si le quedan menos de 15 días
 * (las acciones son las únicas, junto con los route handlers, que pueden escribir cookies).
 */
export async function sesionAccion(): Promise<EstadoSesion> {
  const s = await leerSesion();
  if (s.estado === "ok" && hayQueRenovar(s.sesion, Date.now())) {
    try {
      await guardarSesion(nuevaSesion(s.email, Date.now()));
    } catch (error) {
      log({ evento: "panel_sesion_no_renovada", error });
    }
  }
  return s;
}
