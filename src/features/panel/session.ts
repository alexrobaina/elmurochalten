// Sesión del panel (AD-8): cookie firmada con HMAC-SHA256, sin base de datos, y login de Google con OIDC
// (código, `state` y PKCE) con fetch directo a Google. Sin librerías de auth. Funciones sin estado: las rutas
// leen y escriben las cookies (src/lib/panel/session.ts).
import { createHash, createHmac, randomBytes, timingSafeEqual } from "node:crypto";

const DIA_MS = 24 * 60 * 60 * 1000;
/** La sesión dura 30 días y se renueva sola cuando le quedan menos de 15: no se corta en pleno servicio. */
export const DURACION_SESION_MS = 30 * DIA_MS;
export const RENOVAR_ANTES_MS = 15 * DIA_MS;
/** La cookie temporal del login (state, verifier y vuelta) dura 10 minutos. */
export const DURACION_TEMPORAL_MS = 10 * 60 * 1000;

export type Sesion = { email: string; vence: number };
export type Temporal = { state: string; verifier: string; vuelta: string; vence: number };

const b64 = (s: string | Buffer) => Buffer.from(s).toString("base64url");
const hmac = (datos: string, secreto: string) => createHmac("sha256", secreto).update(datos).digest("base64url");

function firmar(valor: object, secreto: string): string {
  const datos = b64(JSON.stringify(valor));
  return `${datos}.${hmac(datos, secreto)}`;
}

function abrir(cookie: string | undefined, secreto: string): Record<string, unknown> | null {
  if (!cookie) return null;
  const [datos, firma, ...resto] = cookie.split(".");
  if (!datos || !firma || resto.length) return null;
  const a = Buffer.from(hmac(datos, secreto));
  const b = Buffer.from(firma);
  if (a.length !== b.length || !timingSafeEqual(a, b)) return null;
  try {
    const v = JSON.parse(Buffer.from(datos, "base64url").toString("utf8"));
    return v && typeof v === "object" ? v : null;
  } catch {
    return null;
  }
}

export const firmarSesion = (s: Sesion, secreto: string) => firmar({ e: s.email, v: s.vence }, secreto);

/** La sesión si la firma coincide y no venció; si no, null. */
export function verificarSesion(cookie: string | undefined, secreto: string, ahora: number): Sesion | null {
  const v = abrir(cookie, secreto);
  if (!v || typeof v.e !== "string" || typeof v.v !== "number" || v.v <= ahora) return null;
  return { email: v.e, vence: v.v };
}

export const nuevaSesion = (email: string, ahora: number): Sesion => ({ email: email.trim().toLowerCase(), vence: ahora + DURACION_SESION_MS });

/** ¿Le quedan menos de 15 días? Entonces se vuelve a firmar con 30 días más. */
export const hayQueRenovar = (s: Sesion, ahora: number) => s.vence - ahora < RENOVAR_ANTES_MS;

/** La lista de acceso: `panel_emails` de Config más `PANEL_EMAILS_ADMIN`, en minúsculas. */
export const listaPanel = (config: string[], admin: string[]) => new Set([...config, ...admin].map((m) => m.trim().toLowerCase()).filter(Boolean));

export const tieneAcceso = (email: string, lista: Set<string>) => lista.has(email.trim().toLowerCase());

/**
 * Ruta de vuelta después del login: solo `/panel` o algo que empiece con `/panel/`. Nunca `//`, `/\` ni una URL
 * absoluta (open redirect): cualquier otra cosa vuelve a `/panel`.
 */
export function vueltaSegura(ruta: unknown): string {
  if (typeof ruta !== "string" || ruta.length > 512) return "/panel";
  if (/[\\\u0000-\u001f]/.test(ruta)) return "/panel";
  if (ruta !== "/panel" && !ruta.startsWith("/panel/") && !ruta.startsWith("/panel?")) return "/panel";
  if (ruta.includes("//")) return "/panel";
  try {
    // Lo que el navegador resolvería: tiene que quedar en el mismo origen y bajo /panel.
    const u = new URL(ruta, "https://el-muro.invalid");
    if (u.origin !== "https://el-muro.invalid" || (u.pathname !== "/panel" && !u.pathname.startsWith("/panel/"))) return "/panel";
    return `${u.pathname}${u.search}`;
  } catch {
    return "/panel";
  }
}

// ── OIDC con Google ──────────────────────────────────────────────────────────────────────────────────────

export const GOOGLE_AUTH = "https://accounts.google.com/o/oauth2/v2/auth";
export const GOOGLE_TOKEN = "https://oauth2.googleapis.com/token";
const EMISORES = new Set(["https://accounts.google.com", "accounts.google.com"]);

/** `state` y el par PKCE (S256) de un intento de login. */
export function nuevoIntento(vuelta: string, ahora: number): Temporal & { challenge: string } {
  const verifier = b64(randomBytes(32));
  return {
    state: b64(randomBytes(24)),
    verifier,
    challenge: createHash("sha256").update(verifier).digest("base64url"),
    vuelta: vueltaSegura(vuelta),
    vence: ahora + DURACION_TEMPORAL_MS,
  };
}

export const firmarTemporal = (t: Temporal, secreto: string) => firmar({ s: t.state, c: t.verifier, r: t.vuelta, v: t.vence }, secreto);

export function verificarTemporal(cookie: string | undefined, secreto: string, ahora: number): Temporal | null {
  const v = abrir(cookie, secreto);
  if (!v || typeof v.s !== "string" || typeof v.c !== "string" || typeof v.r !== "string" || typeof v.v !== "number" || v.v <= ahora) return null;
  return { state: v.s, verifier: v.c, vuelta: vueltaSegura(v.r), vence: v.v };
}

/** `redirect_uri` sale siempre del dominio configurado (NEXT_PUBLIC_SITE_URL), nunca del Host del pedido. */
export const redirectUri = (base: string) => `${base.replace(/\/+$/, "")}/panel/auth/callback`;

export function urlAutorizacion(p: { clientId: string; redirectUri: string; state: string; challenge: string }): string {
  const q = new URLSearchParams({
    client_id: p.clientId,
    redirect_uri: p.redirectUri,
    response_type: "code",
    scope: "openid email",
    state: p.state,
    code_challenge: p.challenge,
    code_challenge_method: "S256",
    prompt: "select_account",
  });
  return `${GOOGLE_AUTH}?${q}`;
}

export type ErrorLogin = "google" | "state" | "token" | "mail_no_verificado";

/** Cambia el código por el id_token en el endpoint de Google (con el client secret y el verifier de PKCE). */
export async function intercambiarCodigo(
  p: { code: string; verifier: string; clientId: string; clientSecret: string; redirectUri: string },
  fetcher: typeof fetch = fetch,
): Promise<{ ok: true; idToken: string } | { ok: false; error: ErrorLogin }> {
  try {
    const r = await fetcher(GOOGLE_TOKEN, {
      method: "POST",
      headers: { "content-type": "application/x-www-form-urlencoded" },
      body: new URLSearchParams({
        code: p.code,
        code_verifier: p.verifier,
        client_id: p.clientId,
        client_secret: p.clientSecret,
        redirect_uri: p.redirectUri,
        grant_type: "authorization_code",
      }),
      signal: AbortSignal.timeout(8000),
    });
    if (!r.ok) return { ok: false, error: "token" };
    const j = (await r.json()) as { id_token?: unknown };
    return typeof j.id_token === "string" ? { ok: true, idToken: j.id_token } : { ok: false, error: "token" };
  } catch {
    return { ok: false, error: "google" };
  }
}

/**
 * Valida el id_token que devolvió el endpoint de token de Google: `aud` (nuestro client id), `iss`, `exp` y
 * `email_verified`. Llega por una conexión TLS directa con Google a cambio del código, así que (OIDC Core 3.1.3.7)
 * TLS valida al emisor y no hace falta verificar la firma con las claves públicas.
 */
export function validarIdToken(idToken: string, clientId: string, ahora: number): { ok: true; email: string } | { ok: false; error: ErrorLogin } {
  const partes = idToken.split(".");
  if (partes.length !== 3) return { ok: false, error: "token" };
  let c: Record<string, unknown>;
  try {
    c = JSON.parse(Buffer.from(partes[1], "base64url").toString("utf8"));
  } catch {
    return { ok: false, error: "token" };
  }
  if (!c || typeof c !== "object" || Array.isArray(c)) return { ok: false, error: "token" };
  const aud = Array.isArray(c.aud) ? c.aud : [c.aud];
  if (!aud.includes(clientId)) return { ok: false, error: "token" };
  if (typeof c.iss !== "string" || !EMISORES.has(c.iss)) return { ok: false, error: "token" };
  if (typeof c.exp !== "number" || c.exp * 1000 <= ahora) return { ok: false, error: "token" };
  if (typeof c.email !== "string" || !c.email) return { ok: false, error: "token" };
  if (c.email_verified !== true && c.email_verified !== "true") return { ok: false, error: "mail_no_verificado" };
  return { ok: true, email: c.email.toLowerCase() };
}
