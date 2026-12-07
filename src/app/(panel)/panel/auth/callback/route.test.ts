// Google login callback (AD-8): state, code exchange, mail allowlist and session cookie.
import { NextRequest } from "next/server";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { fail, ok } from "@/lib/result";

const status = vi.hoisted(() => {
  process.env.PANEL_SECRET = "p".repeat(32);
  process.env.GOOGLE_OAUTH_CLIENT_ID = "cid.apps.googleusercontent.com";
  process.env.GOOGLE_OAUTH_CLIENT_SECRET = "secret";
  return { cookies: new Map<string, string>(), emails: "virginia@elmuro.test", configDown: false };
});

vi.mock("next/headers", () => ({
  cookies: async () => ({
    get: (n: string) => (status.cookies.has(n) ? { name: n, value: status.cookies.get(n) } : undefined),
    set: (n: string, v: string, o?: { maxAge?: number }) => (v === "" || o?.maxAge === 0 ? status.cookies.delete(n) : status.cookies.set(n, v)),
  }),
}));
vi.mock("@/lib/container", () => ({
  getRepos: async () => ({
    config: { readConfig: async () => (status.configDown ? fail("service_unavailable" as const) : ok([{ clave: "panel_emails", valor: status.emails }])) },
  }),
}));

const { GET } = await import("./route");
const { signLoginState, verifySession } = await import("@/features/panel/session");

const SECRET = "p".repeat(32);
const LOGIN_STATE = "panel_login";
const SESSION = "panel_sesion";
const idToken = (email: string) =>
  `x.${Buffer.from(JSON.stringify({ aud: "cid.apps.googleusercontent.com", iss: "https://accounts.google.com", exp: Date.now() / 1000 + 600, email, email_verified: true })).toString("base64url")}.y`;

function withAttempt(returnTo = "/panel/semana") {
  status.cookies.set(LOGIN_STATE, signLoginState({ state: "st", verifier: "ver", returnTo, expires: Date.now() + 60_000 }, SECRET));
}
const google = (email: string) => vi.stubGlobal("fetch", vi.fn(async () => new Response(JSON.stringify({ id_token: idToken(email) }), { status: 200 })));
const call = (q: string) => GET(new NextRequest(`https://elmuro.test/panel/auth/callback?${q}`));

beforeEach(() => {
  status.cookies.clear();
  status.emails = "virginia@elmuro.test";
  status.configDown = false;
});
afterEach(() => vi.unstubAllGlobals());

describe("Google callback", () => {
  it("state mismatch: to Entrar with error=google, no session cookie", async () => {
    withAttempt();
    google("virginia@elmuro.test");
    const r = await call("code=c&state=otro");
    expect(r.headers.get("location")).toBe("https://elmuro.test/panel/entrar?error=google");
    expect(status.cookies.has(SESSION)).toBe(false);
    expect(status.cookies.has(LOGIN_STATE)).toBe(false);
  });

  it("mail not on the allowlist: error=acceso, no session cookie", async () => {
    withAttempt();
    google("intruso@gmail.com");
    const r = await call("code=c&state=st");
    expect(r.headers.get("location")).toBe("https://elmuro.test/panel/entrar?error=acceso");
    expect(status.cookies.has(SESSION)).toBe(false);
  });

  it("Config down: error=config, no session cookie", async () => {
    withAttempt();
    google("virginia@elmuro.test");
    status.configDown = true;
    const r = await call("code=c&state=st");
    expect(r.headers.get("location")).toBe("https://elmuro.test/panel/entrar?error=config");
    expect(status.cookies.has(SESSION)).toBe(false);
  });

  it("good callback: back to the requested screen with the session cookie, temporary cookie deleted", async () => {
    withAttempt("/panel/semana");
    google("Virginia@ElMuro.test");
    const r = await call("code=c&state=st");
    expect(r.headers.get("location")).toBe("https://elmuro.test/panel/semana");
    expect(verifySession(status.cookies.get(SESSION), SECRET, Date.now())?.email).toBe("virginia@elmuro.test");
    expect(status.cookies.has(LOGIN_STATE)).toBe(false);
  });
});
