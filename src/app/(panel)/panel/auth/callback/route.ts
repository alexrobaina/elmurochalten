// Vuelta del login de Google (AD-8): verifica `state` con la cookie temporal (que se borra acá), cambia el código
// por el id_token con PKCE, valida aud, iss, exp y email_verified, y revisa la lista de mails. Fuera de la
// lista, no se crea la cookie de sesión.
import { cookies } from "next/headers";
import { NextResponse, type NextRequest } from "next/server";
import { exchangeCode, redirectUri, validateIdToken, verifyLoginState } from "@/features/panel/session";
import { env } from "@/lib/env";
import { log } from "@/lib/log";
import { createSession, cookieNames, cookieOptions, checkAccess, panelSecret } from "@/lib/panel/session";
import { SITE_URL } from "@/lib/site-url";

const go = (request: NextRequest, path: string) => NextResponse.redirect(new URL(path, request.nextUrl.origin), 303);

export async function GET(request: NextRequest) {
  const jar = await cookies();
  const name = cookieNames().loginState;
  const loginState = verifyLoginState(jar.get(name)?.value, panelSecret(), Date.now());
  // Borrada en el callback. Con los mismos atributos (Secure, Path=/), que `__Host-` exige también para borrarla.
  jar.set(name, "", cookieOptions(0));

  const q = request.nextUrl.searchParams;
  const code = q.get("code");
  const e = env();
  if (!loginState || !code || q.get("error") || q.get("state") !== loginState.state || !e.GOOGLE_OAUTH_CLIENT_ID || !e.GOOGLE_OAUTH_CLIENT_SECRET) {
    log({ event: "panel_login_rechazado", reason: !loginState ? "sin_cookie" : q.get("error") ? "google" : "state" });
    return go(request, "/panel/entrar?error=google");
  }

  const token = await exchangeCode({
    code,
    verifier: loginState.verifier,
    clientId: e.GOOGLE_OAUTH_CLIENT_ID,
    clientSecret: e.GOOGLE_OAUTH_CLIENT_SECRET,
    redirectUri: redirectUri(SITE_URL),
  });
  if (!token.ok) {
    log({ event: "panel_login_rechazado", reason: token.error });
    return go(request, "/panel/entrar?error=google");
  }
  const id = validateIdToken(token.idToken, e.GOOGLE_OAUTH_CLIENT_ID, Date.now());
  if (!id.ok) {
    log({ event: "panel_login_rechazado", reason: id.error });
    return go(request, "/panel/entrar?error=google");
  }
  const access = await checkAccess(id.email);
  if (access === "sin_acceso") return go(request, "/panel/entrar?error=acceso");
  if (access === "config_caida") return go(request, "/panel/entrar?error=config");
  await createSession(id.email);
  log({ event: "panel_login" });
  return go(request, loginState.returnTo);
}
