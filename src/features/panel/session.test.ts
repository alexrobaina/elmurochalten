// Sesión del panel (AD-8): cookie firmada, lista de mails, vuelta segura y OIDC con Google.
import { describe, expect, it, vi } from "vitest";
import {
  DURACION_SESION_MS,
  firmarSesion,
  firmarTemporal,
  hayQueRenovar,
  intercambiarCodigo,
  listaPanel,
  nuevaSesion,
  nuevoIntento,
  redirectUri,
  tieneAcceso,
  urlAutorizacion,
  validarIdToken,
  verificarSesion,
  verificarTemporal,
  vueltaSegura,
} from "./session";

const SECRETO = "p".repeat(32);
const AHORA = Date.parse("2026-11-27T21:00:00Z");
const DIA = 24 * 60 * 60 * 1000;

describe("cookie de sesión", () => {
  it("firma y verifica; otra firma, otro secreto o vencida: null", () => {
    const s = nuevaSesion("Virginia@ElMuro.test", AHORA);
    expect(s).toEqual({ email: "virginia@elmuro.test", vence: AHORA + DURACION_SESION_MS });
    const c = firmarSesion(s, SECRETO);
    expect(verificarSesion(c, SECRETO, AHORA)).toEqual(s);
    expect(verificarSesion(c, "q".repeat(32), AHORA)).toBeNull();
    expect(verificarSesion(c.replace(/.$/, (x) => (x === "A" ? "B" : "A")), SECRETO, AHORA)).toBeNull();
    const [datos, firma] = c.split(".");
    const otro = Buffer.from(JSON.stringify({ e: "intruso@x.com", v: AHORA + DIA })).toString("base64url");
    expect(verificarSesion(`${otro}.${firma}`, SECRETO, AHORA)).toBeNull();
    expect(verificarSesion(`${datos}.${firma}`, SECRETO, AHORA + DURACION_SESION_MS)).toBeNull();
    expect(verificarSesion(undefined, SECRETO, AHORA)).toBeNull();
    expect(verificarSesion("basura", SECRETO, AHORA)).toBeNull();
  });

  it("dura 30 días y se renueva cuando le quedan menos de 15", () => {
    const s = nuevaSesion("a@x.com", AHORA);
    expect(hayQueRenovar(s, AHORA + 14 * DIA)).toBe(false);
    expect(hayQueRenovar(s, AHORA + 16 * DIA)).toBe(true);
  });

  it("la lista es panel_emails + PANEL_EMAILS_ADMIN, en minúsculas", () => {
    const lista = listaPanel(["Virginia@ElMuro.test "], ["hola@lenga.studio"]);
    expect(tieneAcceso("virginia@elmuro.test", lista)).toBe(true);
    expect(tieneAcceso("HOLA@lenga.studio", lista)).toBe(true);
    expect(tieneAcceso("otro@gmail.com", lista)).toBe(false);
  });
});

describe("ruta de vuelta", () => {
  it.each([
    ["/panel", "/panel"],
    ["/panel/semana", "/panel/semana"],
    ["/panel?dia=2026-11-28", "/panel?dia=2026-11-28"],
    ["//evil.com", "/panel"],
    ["https://evil.com/panel", "/panel"],
    ["/\\evil.com", "/panel"],
    ["/panel/../evil", "/panel"],
    ["/panelx", "/panel"],
    ["/panel//evil.com", "/panel"],
    ["javascript:alert(1)", "/panel"],
    [undefined, "/panel"],
  ])("%s → %s", (ruta, esperado) => expect(vueltaSegura(ruta)).toBe(esperado));
});

describe("OIDC con Google", () => {
  it("state, verifier y vuelta en una cookie temporal firmada de 10 minutos; PKCE S256", () => {
    const i = nuevoIntento("//evil.com", AHORA);
    expect(i.vuelta).toBe("/panel");
    expect(i.challenge).not.toBe(i.verifier);
    const c = firmarTemporal(i, SECRETO);
    expect(verificarTemporal(c, SECRETO, AHORA + 9 * 60_000)).toMatchObject({ state: i.state, verifier: i.verifier, vuelta: "/panel" });
    expect(verificarTemporal(c, SECRETO, AHORA + 11 * 60_000)).toBeNull();
    expect(verificarTemporal(c, "q".repeat(32), AHORA)).toBeNull();
  });

  it("la URL de Google lleva code, state, PKCE, openid email y el redirect_uri del dominio configurado", () => {
    const u = new URL(urlAutorizacion({ clientId: "cid", redirectUri: redirectUri("https://elmuro.test/"), state: "st", challenge: "ch" }));
    expect(u.origin + u.pathname).toBe("https://accounts.google.com/o/oauth2/v2/auth");
    expect(Object.fromEntries(u.searchParams)).toMatchObject({
      client_id: "cid",
      redirect_uri: "https://elmuro.test/panel/auth/callback",
      response_type: "code",
      scope: "openid email",
      state: "st",
      code_challenge: "ch",
      code_challenge_method: "S256",
    });
  });

  it("intercambia el código con el verifier", async () => {
    const f = vi.fn(async () => new Response(JSON.stringify({ id_token: "a.b.c" }), { status: 200 }));
    expect(await intercambiarCodigo({ code: "c", verifier: "v", clientId: "cid", clientSecret: "s", redirectUri: "https://elmuro.test/panel/auth/callback" }, f)).toEqual({ ok: true, idToken: "a.b.c" });
    const cuerpo = new URLSearchParams(String((f.mock.calls[0] as unknown as [string, RequestInit])[1].body));
    expect(Object.fromEntries(cuerpo)).toMatchObject({ code: "c", code_verifier: "v", grant_type: "authorization_code" });
    expect(await intercambiarCodigo({ code: "c", verifier: "v", clientId: "cid", clientSecret: "s", redirectUri: "x" }, async () => new Response("no", { status: 400 }))).toEqual({ ok: false, error: "token" });
  });

  const token = (c: Record<string, unknown>) => `x.${Buffer.from(JSON.stringify(c)).toString("base64url")}.y`;
  const bueno = { aud: "cid", iss: "https://accounts.google.com", exp: AHORA / 1000 + 600, email: "Virginia@ElMuro.test", email_verified: true };

  it("valida aud, iss, exp y email_verified", () => {
    expect(validarIdToken(token(bueno), "cid", AHORA)).toEqual({ ok: true, email: "virginia@elmuro.test" });
    expect(validarIdToken(token({ ...bueno, iss: "accounts.google.com" }), "cid", AHORA).ok).toBe(true);
    expect(validarIdToken(token({ ...bueno, aud: "otro" }), "cid", AHORA)).toEqual({ ok: false, error: "token" });
    expect(validarIdToken(token({ ...bueno, iss: "https://evil.com" }), "cid", AHORA)).toEqual({ ok: false, error: "token" });
    expect(validarIdToken(token({ ...bueno, exp: AHORA / 1000 - 1 }), "cid", AHORA)).toEqual({ ok: false, error: "token" });
    expect(validarIdToken(token({ ...bueno, email_verified: false }), "cid", AHORA)).toEqual({ ok: false, error: "mail_no_verificado" });
    expect(validarIdToken("no-es-un-jwt", "cid", AHORA)).toEqual({ ok: false, error: "token" });
    // Un payload que decodifica a algo que no es un objeto: rechazado, sin excepción.
    for (const raro of ["null", "42", '"texto"', "[]"]) expect(validarIdToken(`x.${Buffer.from(raro).toString("base64url")}.y`, "cid", AHORA)).toEqual({ ok: false, error: "token" });
  });
});
