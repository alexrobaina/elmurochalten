// Server-side panel session (AD-8): every page and server action verifies it, and the email allowlist is
// checked on every request. Never in the layout (with cacheComponents, whatever reads cookies() goes inside <Suspense>).
import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { connection } from "next/server";
import { getConfig } from "@/features/config/service";
import { signSession, needsRenewal, panelAllowlist, newSession, hasAccess, verifySession, SESSION_DURATION_MS, type Session } from "@/features/panel/session";
import { getRepos } from "@/lib/container";
import { env, isLocalDevMachine, adminEmails } from "@/lib/env";
import { log } from "@/lib/log";

/** Only on a development machine: the cookie can't carry Secure or `__Host-` over http://localhost. */
const LOCAL_SECRET = "local-development-only-panel-never-use-in-production";
/** Email of the simulated login (DATA_SOURCE=local, no host): always has access in development. */
export const SIMULATED_EMAIL = "equipo@elmuro.local";

export function cookieNames() {
  const local = isLocalDevMachine(env());
  return { session: local ? "panel_sesion" : "__Host-panel_sesion", loginState: local ? "panel_login" : "__Host-panel_login" };
}

export function panelSecret(): string {
  const e = env();
  if (e.PANEL_SECRET) return e.PANEL_SECRET;
  // The public secret only on a development machine: on any host (a local preview too) it's missing.
  if (isLocalDevMachine(e)) return LOCAL_SECRET;
  throw new Error("PANEL_SECRET is missing");
}

/** httpOnly, SameSite=Lax and, outside development, Secure (with the `__Host-` prefix, Path=/ and no Domain). */
export const cookieOptions = (maxAgeSec: number) =>
  ({ httpOnly: true, sameSite: "lax", secure: !isLocalDevMachine(env()), path: "/", maxAge: maxAgeSec }) as const;

/** The simulated login exists only with sample data on a development machine and no OAuth client. */
export const simulatedLogin = () => isLocalDevMachine(env()) && !env().GOOGLE_OAUTH_CLIENT_ID;

export type SessionState =
  | { status: "ok"; email: string; session: Session }
  | { status: "no_session" }
  | { status: "no_access"; email: string }
  /** Config didn't respond: the error band is shown, never "no access". */
  | { status: "config_down"; email: string };

/** Is this email allowed in? `panel_emails` (Config) + `PANEL_EMAILS_ADMIN` (env), checked on every request. */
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
  // The session is validated against the request time: it never goes into a prerender.
  await connection();
  const value = (await cookies()).get(cookieNames().session)?.value;
  const session = verifySession(value, panelSecret(), Date.now());
  if (!session) return { status: "no_session" };
  const access = await checkAccess(session.email);
  return access === "ok" ? { status: "ok", email: session.email, session } : { status: access, email: session.email };
}

/** Writes the session cookie (in a route handler or a server action). */
export async function saveSession(s: Session) {
  (await cookies()).set(cookieNames().session, signSession(s, panelSecret()), cookieOptions(Math.floor(SESSION_DURATION_MS / 1000)));
}

export async function createSession(email: string) {
  await saveSession(newSession(email, Date.now()));
}

export type MenuAccess = "yes" | "no" | "config_down";

/**
 * Can this email edit the menu (AD-21)? `carta_emails` (Config) + `PANEL_EMAILS_ADMIN` (env), checked on every request
 * like panel access. They also need panel access (`panel_emails`) to get in. If Config doesn't respond: `config_down`
 * (the error band, never "no access").
 */
export async function canEditMenu(email: string): Promise<MenuAccess> {
  const e = env();
  const admin = adminEmails(e);
  if (isLocalDevMachine(e)) admin.push(SIMULATED_EMAIL);
  if (hasAccess(email, panelAllowlist([], admin))) return "yes";
  try {
    const { config, available } = await getConfig((await getRepos()).config);
    if (!available) return "config_down";
    return hasAccess(email, panelAllowlist(config.carta_emails, admin)) ? "yes" : "no";
  } catch (error) {
    log({ event: "panel_config_down", error });
    return "config_down";
  }
}

/**
 * For pages: with no session, to Entrar with the return to this screen; with no access, to Entrar with the notice.
 * If Config doesn't respond, returns `config_down` and the page shows the error band. `menu`: shows the Carta tab
 * (`menuAccess` tells the Carta page "no" apart from Config down).
 */
export async function requireSession(path: string): Promise<{ email: string; configDown: boolean; menu: boolean; menuAccess: MenuAccess }> {
  const s = await readSession();
  if (s.status === "no_session") redirect(`/panel/entrar?vuelta=${encodeURIComponent(path)}`);
  if (s.status === "no_access") redirect("/panel/entrar?error=acceso");
  const configDown = s.status === "config_down";
  const menuAccess: MenuAccess = configDown ? "config_down" : await canEditMenu(s.email);
  return { email: s.email, configDown, menu: menuAccess === "yes", menuAccess };
}

/**
 * For server actions: verifies the session and the allowlist, and renews the cookie if fewer than 15 days remain
 * (actions are the only ones, along with route handlers, that can write cookies).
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
