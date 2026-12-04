// Vuelta del login de Google (AD-8): state, intercambio del código, lista de mails y cookie de sesión.
import { NextRequest } from "next/server";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { falla, ok } from "@/lib/resultado";

const estado = vi.hoisted(() => {
  process.env.PANEL_SECRET = "p".repeat(32);
  process.env.GOOGLE_OAUTH_CLIENT_ID = "cid.apps.googleusercontent.com";
  process.env.GOOGLE_OAUTH_CLIENT_SECRET = "secreto";
  return { cookies: new Map<string, string>(), emails: "virginia@elmuro.test", configCaida: false };
});

vi.mock("next/headers", () => ({
  cookies: async () => ({
    get: (n: string) => (estado.cookies.has(n) ? { name: n, value: estado.cookies.get(n) } : undefined),
    set: (n: string, v: string, o?: { maxAge?: number }) => (v === "" || o?.maxAge === 0 ? estado.cookies.delete(n) : estado.cookies.set(n, v)),
  }),
}));
vi.mock("@/lib/container", () => ({
  getRepos: async () => ({
    config: { leerConfig: async () => (estado.configCaida ? falla("servicio_no_disponible" as const) : ok([{ clave: "panel_emails", valor: estado.emails }])) },
  }),
}));

const { GET } = await import("./route");
const { firmarTemporal, verificarSesion } = await import("@/features/panel/sesion");

const SECRETO = "p".repeat(32);
const TEMPORAL = "panel_login";
const SESION = "panel_sesion";
const idToken = (email: string) =>
  `x.${Buffer.from(JSON.stringify({ aud: "cid.apps.googleusercontent.com", iss: "https://accounts.google.com", exp: Date.now() / 1000 + 600, email, email_verified: true })).toString("base64url")}.y`;

function conIntento(vuelta = "/panel/semana") {
  estado.cookies.set(TEMPORAL, firmarTemporal({ state: "st", verifier: "ver", vuelta, vence: Date.now() + 60_000 }, SECRETO));
}
const google = (email: string) => vi.stubGlobal("fetch", vi.fn(async () => new Response(JSON.stringify({ id_token: idToken(email) }), { status: 200 })));
const llamar = (q: string) => GET(new NextRequest(`https://elmuro.test/panel/auth/callback?${q}`));

beforeEach(() => {
  estado.cookies.clear();
  estado.emails = "virginia@elmuro.test";
  estado.configCaida = false;
});
afterEach(() => vi.unstubAllGlobals());

describe("callback de Google", () => {
  it("state que no coincide: a Entrar con error=google, sin cookie de sesión", async () => {
    conIntento();
    google("virginia@elmuro.test");
    const r = await llamar("code=c&state=otro");
    expect(r.headers.get("location")).toBe("https://elmuro.test/panel/entrar?error=google");
    expect(estado.cookies.has(SESION)).toBe(false);
    expect(estado.cookies.has(TEMPORAL)).toBe(false);
  });

  it("mail fuera de la lista: error=acceso, sin cookie de sesión", async () => {
    conIntento();
    google("intruso@gmail.com");
    const r = await llamar("code=c&state=st");
    expect(r.headers.get("location")).toBe("https://elmuro.test/panel/entrar?error=acceso");
    expect(estado.cookies.has(SESION)).toBe(false);
  });

  it("Config caída: error=config, sin cookie de sesión", async () => {
    conIntento();
    google("virginia@elmuro.test");
    estado.configCaida = true;
    const r = await llamar("code=c&state=st");
    expect(r.headers.get("location")).toBe("https://elmuro.test/panel/entrar?error=config");
    expect(estado.cookies.has(SESION)).toBe(false);
  });

  it("callback bueno: vuelve a la pantalla pedida con la cookie de sesión y borra la temporal", async () => {
    conIntento("/panel/semana");
    google("Virginia@ElMuro.test");
    const r = await llamar("code=c&state=st");
    expect(r.headers.get("location")).toBe("https://elmuro.test/panel/semana");
    expect(verificarSesion(estado.cookies.get(SESION), SECRETO, Date.now())?.email).toBe("virginia@elmuro.test");
    expect(estado.cookies.has(TEMPORAL)).toBe(false);
  });
});
