// Sesión del panel en el servidor (AD-8): cada página y cada server action la verifican, y la lista de mails se
// revisa en cada pedido. Nunca en el layout (con cacheComponents, lo que lee cookies() va dentro de <Suspense>).
import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { connection } from "next/server";
import { getConfig } from "@/features/config/service";
import { signSession, needsRenewal, panelAllowlist, newSession, hasAccess, verifySession, SESSION_DURATION_MS, type Session } from "@/features/panel/session";
import { getRepos } from "@/lib/container";
import { env, isLocalDevMachine, adminEmails } from "@/lib/env";
import { log } from "@/lib/log";

/** Solo en una máquina de desarrollo: la cookie no puede llevar Secure ni `__Host-` sobre http://localhost. */
const LOCAL_SECRET = "solo-desarrollo-local-panel-no-usar-en-produccion";
/** Mail del login simulado (DATA_SOURCE=local, sin host): siempre tiene acceso en desarrollo. */
export const SIMULATED_EMAIL = "equipo@elmuro.local";

export function cookieNames() {
  const local = isLocalDevMachine(env());
  return { session: local ? "panel_sesion" : "__Host-panel_sesion", loginState: local ? "panel_login" : "__Host-panel_login" };
}

export function panelSecret(): string {
  const e = env();
  if (e.PANEL_SECRET) return e.PANEL_SECRET;
  // El secreto público solo en una máquina de desarrollo: en cualquier host (también un preview local) falta.
  if (isLocalDevMachine(e)) return LOCAL_SECRET;
  throw new Error("falta PANEL_SECRET");
}

/** httpOnly, SameSite=Lax y, fuera de desarrollo, Secure (con prefijo `__Host-`, Path=/ y sin Domain). */
export const cookieOptions = (maxAgeSec: number) =>
  ({ httpOnly: true, sameSite: "lax", secure: !isLocalDevMachine(env()), path: "/", maxAge: maxAgeSec }) as const;

/** El login simulado existe solo con datos de ejemplo en una máquina de desarrollo y sin cliente OAuth. */
export const simulatedLogin = () => isLocalDevMachine(env()) && !env().GOOGLE_OAUTH_CLIENT_ID;

export type SessionState =
  | { status: "ok"; email: string; session: Session }
  | { status: "no_session" }
  | { status: "no_access"; email: string }
  /** Config no respondió: se muestra la banda de error, nunca "sin acceso". */
  | { status: "config_down"; email: string };

/** ¿Este mail entra? `panel_emails` (Config) + `PANEL_EMAILS_ADMIN` (env), revisado en cada pedido. */
export async function checkAccess(email: string): Promise<"ok" | "no_access" | "config_down"> {
  const e = env();
  const admin = adminEmails(e);
  if (isLocalDevMachine(e)) admin.push(SIMULATED_EMAIL);
  if (hasAccess(email, panelAllowlist([], admin))) return "ok";
  try {
    const { config, available } = await getConfig((await getRepos()).config);
    if (!available) return "config_down";
    return hasAccess(email, panelAllowlist(config.panel_emails, admin)) ? "ok" : "no_access";
  } catch (error) {
    log({ event: "panel_config_down", error });
    return "config_down";
  }
}

export async function readSession(): Promise<SessionState> {
  // La sesión se valida contra la hora del pedido: nunca entra en un prerender.
  await connection();
  const value = (await cookies()).get(cookieNames().session)?.value;
  const session = verifySession(value, panelSecret(), Date.now());
  if (!session) return { status: "no_session" };
  const access = await checkAccess(session.email);
  return access === "ok" ? { status: "ok", email: session.email, session } : { status: access, email: session.email };
}

/** Escribe la cookie de sesión (en un route handler o una server action). */
export async function saveSession(s: Session) {
  (await cookies()).set(cookieNames().session, signSession(s, panelSecret()), cookieOptions(Math.floor(SESSION_DURATION_MS / 1000)));
}

export async function createSession(email: string) {
  await saveSession(newSession(email, Date.now()));
}

/**
 * Para las páginas: sin sesión, a Entrar con la vuelta a esta pantalla; sin acceso, a Entrar con el aviso.
 * Si Config no responde, devuelve `config_down` y la página muestra la banda de error.
 */
export async function requireSession(path: string): Promise<{ email: string; configDown: false } | { email: string; configDown: true }> {
  const s = await readSession();
  if (s.status === "no_session") redirect(`/panel/entrar?vuelta=${encodeURIComponent(path)}`);
  if (s.status === "no_access") redirect("/panel/entrar?error=acceso");
  return { email: s.email, configDown: s.status === "config_down" };
}

/**
 * Para las server actions: verifica la sesión y la lista, y renueva la cookie si le quedan menos de 15 días
 * (las acciones son las únicas, junto con los route handlers, que pueden escribir cookies).
 */
export async function actionSession(): Promise<SessionState> {
  const s = await readSession();
  if (s.status === "ok" && needsRenewal(s.session, Date.now())) {
    try {
      await saveSession(newSession(s.email, Date.now()));
    } catch (error) {
      log({ event: "panel_session_not_renewed", error });
    }
  }
  return s;
}
