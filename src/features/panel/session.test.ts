// Panel session (AD-8): signed cookie, email allowlist, safe return path and OIDC with Google.
import { describe, expect, it, vi } from "vitest";
import {
  SESSION_DURATION_MS,
  signSession,
  signLoginState,
  needsRenewal,
  exchangeCode,
  panelAllowlist,
  newSession,
  newLoginAttempt,
  redirectUri,
  hasAccess,
  authorizationUrl,
  validateIdToken,
  verifySession,
  verifyLoginState,
  safeReturnTo,
} from "./session";

const SECRET = "p".repeat(32);
const NOW = Date.parse("2026-11-27T21:00:00Z");
const DAY = 24 * 60 * 60 * 1000;

describe("session cookie", () => {
  it("signs and verifies; another signature, another secret or expired: null", () => {
    const s = newSession("Virginia@ElMuro.test", NOW);
    expect(s).toEqual({ email: "virginia@elmuro.test", expires: NOW + SESSION_DURATION_MS });
    const c = signSession(s, SECRET);
    expect(verifySession(c, SECRET, NOW)).toEqual(s);
    expect(verifySession(c, "q".repeat(32), NOW)).toBeNull();
    expect(verifySession(c.replace(/.$/, (x) => (x === "A" ? "B" : "A")), SECRET, NOW)).toBeNull();
    const [data, signature] = c.split(".");
    const other = Buffer.from(JSON.stringify({ e: "intruder@x.com", v: NOW + DAY })).toString("base64url");
    expect(verifySession(`${other}.${signature}`, SECRET, NOW)).toBeNull();
    expect(verifySession(`${data}.${signature}`, SECRET, NOW + SESSION_DURATION_MS)).toBeNull();
    expect(verifySession(undefined, SECRET, NOW)).toBeNull();
    expect(verifySession("garbage", SECRET, NOW)).toBeNull();
  });

  it("lasts 30 days and renews when fewer than 15 are left", () => {
    const s = newSession("a@x.com", NOW);
    expect(needsRenewal(s, NOW + 14 * DAY)).toBe(false);
    expect(needsRenewal(s, NOW + 16 * DAY)).toBe(true);
  });

  it("the allowlist is panel_emails + PANEL_EMAILS_ADMIN, lowercased", () => {
    const list = panelAllowlist(["Virginia@ElMuro.test "], ["hola@lenga.studio"]);
    expect(hasAccess("virginia@elmuro.test", list)).toBe(true);
    expect(hasAccess("HOLA@lenga.studio", list)).toBe(true);
    expect(hasAccess("other@gmail.com", list)).toBe(false);
  });
});

describe("return path", () => {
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
  ])("%s → %s", (path, expected) => expect(safeReturnTo(path)).toBe(expected));
});

describe("OIDC with Google", () => {
  it("state, verifier and return path in a signed 10-minute temporary cookie; PKCE S256", () => {
    const i = newLoginAttempt("//evil.com", NOW);
    expect(i.returnTo).toBe("/panel");
    expect(i.challenge).not.toBe(i.verifier);
    const c = signLoginState(i, SECRET);
    expect(verifyLoginState(c, SECRET, NOW + 9 * 60_000)).toMatchObject({ state: i.state, verifier: i.verifier, returnTo: "/panel" });
    expect(verifyLoginState(c, SECRET, NOW + 11 * 60_000)).toBeNull();
    expect(verifyLoginState(c, "q".repeat(32), NOW)).toBeNull();
  });

  it("the Google URL carries code, state, PKCE, openid email and the configured domain's redirect_uri", () => {
    const u = new URL(authorizationUrl({ clientId: "cid", redirectUri: redirectUri("https://elmuro.test/"), state: "st", challenge: "ch" }));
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

  it("exchanges the code with the verifier", async () => {
    const f = vi.fn(async () => new Response(JSON.stringify({ id_token: "a.b.c" }), { status: 200 }));
    expect(await exchangeCode({ code: "c", verifier: "v", clientId: "cid", clientSecret: "s", redirectUri: "https://elmuro.test/panel/auth/callback" }, f)).toEqual({ ok: true, idToken: "a.b.c" });
    const body = new URLSearchParams(String((f.mock.calls[0] as unknown as [string, RequestInit])[1].body));
    expect(Object.fromEntries(body)).toMatchObject({ code: "c", code_verifier: "v", grant_type: "authorization_code" });
    expect(await exchangeCode({ code: "c", verifier: "v", clientId: "cid", clientSecret: "s", redirectUri: "x" }, async () => new Response("no", { status: 400 }))).toEqual({ ok: false, error: "token" });
  });

  const token = (c: Record<string, unknown>) => `x.${Buffer.from(JSON.stringify(c)).toString("base64url")}.y`;
  const valid = { aud: "cid", iss: "https://accounts.google.com", exp: NOW / 1000 + 600, email: "Virginia@ElMuro.test", email_verified: true };

  it("validates aud, iss, exp and email_verified", () => {
    expect(validateIdToken(token(valid), "cid", NOW)).toEqual({ ok: true, email: "virginia@elmuro.test" });
    expect(validateIdToken(token({ ...valid, iss: "accounts.google.com" }), "cid", NOW).ok).toBe(true);
    expect(validateIdToken(token({ ...valid, aud: "other" }), "cid", NOW)).toEqual({ ok: false, error: "token" });
    expect(validateIdToken(token({ ...valid, iss: "https://evil.com" }), "cid", NOW)).toEqual({ ok: false, error: "token" });
    expect(validateIdToken(token({ ...valid, exp: NOW / 1000 - 1 }), "cid", NOW)).toEqual({ ok: false, error: "token" });
    expect(validateIdToken(token({ ...valid, email_verified: false }), "cid", NOW)).toEqual({ ok: false, error: "email_not_verified" });
    expect(validateIdToken("not-a-jwt", "cid", NOW)).toEqual({ ok: false, error: "token" });
    // A payload that decodes to something other than an object: rejected, without throwing.
    for (const odd of ["null", "42", '"text"', "[]"]) expect(validateIdToken(`x.${Buffer.from(odd).toString("base64url")}.y`, "cid", NOW)).toEqual({ ok: false, error: "token" });
  });
});
