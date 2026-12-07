// Panel session (AD-8): HMAC-SHA256 signed cookie, no database, and Google login with OIDC
// (code, `state` and PKCE) via direct fetch to Google. No auth libraries. Stateless functions: the routes
// read and write the cookies (src/lib/panel/session.ts).
import { createHash, createHmac, randomBytes, timingSafeEqual } from "node:crypto";

const DAY_MS = 24 * 60 * 60 * 1000;
/** The session lasts 30 days and renews itself when fewer than 15 are left: it never expires mid-service. */
export const SESSION_DURATION_MS = 30 * DAY_MS;
export const RENEW_BEFORE_MS = 15 * DAY_MS;
/** The temporary login cookie (state, verifier and return path) lasts 10 minutes. */
export const LOGIN_STATE_DURATION_MS = 10 * 60 * 1000;

export type Session = { email: string; expires: number };
export type LoginState = { state: string; verifier: string; returnTo: string; expires: number };

const b64 = (s: string | Buffer) => Buffer.from(s).toString("base64url");
const hmac = (data: string, secret: string) => createHmac("sha256", secret).update(data).digest("base64url");

function sign(value: object, secret: string): string {
  const data = b64(JSON.stringify(value));
  return `${data}.${hmac(data, secret)}`;
}

function open(cookie: string | undefined, secret: string): Record<string, unknown> | null {
  if (!cookie) return null;
  const [data, signature, ...rest] = cookie.split(".");
  if (!data || !signature || rest.length) return null;
  const a = Buffer.from(hmac(data, secret));
  const b = Buffer.from(signature);
  if (a.length !== b.length || !timingSafeEqual(a, b)) return null;
  try {
    const v = JSON.parse(Buffer.from(data, "base64url").toString("utf8"));
    return v && typeof v === "object" ? v : null;
  } catch {
    return null;
  }
}

export const signSession = (s: Session, secret: string) => sign({ e: s.email, v: s.expires }, secret);

/** The session if the signature matches and it has not expired; otherwise null. */
export function verifySession(cookie: string | undefined, secret: string, now: number): Session | null {
  const v = open(cookie, secret);
  if (!v || typeof v.e !== "string" || typeof v.v !== "number" || v.v <= now) return null;
  return { email: v.e, expires: v.v };
}

export const newSession = (email: string, now: number): Session => ({ email: email.trim().toLowerCase(), expires: now + SESSION_DURATION_MS });

/** Fewer than 15 days left? Then it is re-signed with 30 more days. */
export const needsRenewal = (s: Session, now: number) => s.expires - now < RENEW_BEFORE_MS;

/** The access list: `panel_emails` from Config plus `PANEL_EMAILS_ADMIN`, lowercased. */
export const panelAllowlist = (config: string[], admin: string[]) => new Set([...config, ...admin].map((m) => m.trim().toLowerCase()).filter(Boolean));

export const hasAccess = (email: string, list: Set<string>) => list.has(email.trim().toLowerCase());

/**
 * Return path after login: only `/panel` or something starting with `/panel/`. Never `//`, `/\` or an absolute
 * URL (open redirect): anything else goes back to `/panel`.
 */
export function safeReturnTo(path: unknown): string {
  if (typeof path !== "string" || path.length > 512) return "/panel";
  if (/[\\\u0000-\u001f]/.test(path)) return "/panel";
  if (path !== "/panel" && !path.startsWith("/panel/") && !path.startsWith("/panel?")) return "/panel";
  if (path.includes("//")) return "/panel";
  try {
    // What the browser would resolve: it must stay on the same origin and under /panel.
    const u = new URL(path, "https://el-muro.invalid");
    if (u.origin !== "https://el-muro.invalid" || (u.pathname !== "/panel" && !u.pathname.startsWith("/panel/"))) return "/panel";
    return `${u.pathname}${u.search}`;
  } catch {
    return "/panel";
  }
}

// ── OIDC with Google ─────────────────────────────────────────────────────────────────────────────────────

export const GOOGLE_AUTH = "https://accounts.google.com/o/oauth2/v2/auth";
export const GOOGLE_TOKEN = "https://oauth2.googleapis.com/token";
const ISSUERS = new Set(["https://accounts.google.com", "accounts.google.com"]);

/** `state` and the PKCE (S256) pair for a login attempt. */
export function newLoginAttempt(returnTo: string, now: number): LoginState & { challenge: string } {
  const verifier = b64(randomBytes(32));
  return {
    state: b64(randomBytes(24)),
    verifier,
    challenge: createHash("sha256").update(verifier).digest("base64url"),
    returnTo: safeReturnTo(returnTo),
    expires: now + LOGIN_STATE_DURATION_MS,
  };
}

export const signLoginState = (t: LoginState, secret: string) => sign({ s: t.state, c: t.verifier, r: t.returnTo, v: t.expires }, secret);

export function verifyLoginState(cookie: string | undefined, secret: string, now: number): LoginState | null {
  const v = open(cookie, secret);
  if (!v || typeof v.s !== "string" || typeof v.c !== "string" || typeof v.r !== "string" || typeof v.v !== "number" || v.v <= now) return null;
  return { state: v.s, verifier: v.c, returnTo: safeReturnTo(v.r), expires: v.v };
}

/** `redirect_uri` always comes from the configured domain (NEXT_PUBLIC_SITE_URL), never from the request Host. */
export const redirectUri = (base: string) => `${base.replace(/\/+$/, "")}/panel/auth/callback`;

export function authorizationUrl(p: { clientId: string; redirectUri: string; state: string; challenge: string }): string {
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

export type ErrorLogin = "google" | "state" | "token" | "email_not_verified";

/** Exchanges the code for the id_token at Google's endpoint (with the client secret and the PKCE verifier). */
export async function exchangeCode(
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
 * Validates the id_token returned by Google's token endpoint: `aud` (our client id), `iss`, `exp` and
 * `email_verified`. It arrives over a direct TLS connection with Google in exchange for the code, so (OIDC Core 3.1.3.7)
 * TLS validates the issuer and there is no need to verify the signature with the public keys.
 */
export function validateIdToken(idToken: string, clientId: string, now: number): { ok: true; email: string } | { ok: false; error: ErrorLogin } {
  const parts = idToken.split(".");
  if (parts.length !== 3) return { ok: false, error: "token" };
  let c: Record<string, unknown>;
  try {
    c = JSON.parse(Buffer.from(parts[1], "base64url").toString("utf8"));
  } catch {
    return { ok: false, error: "token" };
  }
  if (!c || typeof c !== "object" || Array.isArray(c)) return { ok: false, error: "token" };
  const aud = Array.isArray(c.aud) ? c.aud : [c.aud];
  if (!aud.includes(clientId)) return { ok: false, error: "token" };
  if (typeof c.iss !== "string" || !ISSUERS.has(c.iss)) return { ok: false, error: "token" };
  if (typeof c.exp !== "number" || c.exp * 1000 <= now) return { ok: false, error: "token" };
  if (typeof c.email !== "string" || !c.email) return { ok: false, error: "token" };
  if (c.email_verified !== true && c.email_verified !== "true") return { ok: false, error: "email_not_verified" };
  return { ok: true, email: c.email.toLowerCase() };
}
