// Empieza el login de Google (AD-8): OIDC con código, `state` y PKCE. state, verifier y la ruta de vuelta van en
// una cookie temporal firmada (httpOnly, SameSite=Lax, 10 min). En una máquina de desarrollo con datos de
// ejemplo y sin cliente OAuth, el login es simulado.
import { cookies } from "next/headers";
import { NextResponse, type NextRequest } from "next/server";
import { signLoginState, newLoginAttempt, redirectUri, authorizationUrl, safeReturnTo, LOGIN_STATE_DURATION_MS } from "@/features/panel/session";
import { env, isLocalDevMachine } from "@/lib/env";
import { log } from "@/lib/log";
import { createSession, simulatedLogin, SIMULATED_EMAIL, cookieNames, cookieOptions, checkAccess, panelSecret } from "@/lib/panel/session";
import { SITE_URL } from "@/lib/site-url";

const go = (request: NextRequest, path: string) => NextResponse.redirect(new URL(path, request.nextUrl.origin), 303);

export async function GET(request: NextRequest) {
  // La cookie temporal es `__Host-`: solo vuelve al mismo host. Si el login empezó en otro (www y sin www), se
  // empieza de nuevo en el dominio configurado, que es adonde Google manda el callback.
  if (!isLocalDevMachine(env())) {
    const canonical = new URL(SITE_URL).origin;
    if (request.nextUrl.origin !== canonical) return NextResponse.redirect(new URL(`${request.nextUrl.pathname}${request.nextUrl.search}`, canonical), 307);
  }
  const returnTo = safeReturnTo(request.nextUrl.searchParams.get("vuelta"));

  if (simulatedLogin()) {
    const requestedEmail = (request.nextUrl.searchParams.get("email") ?? "").trim().toLowerCase();
    const email = /^[^\s@]+@[^\s@]+$/.test(requestedEmail) ? requestedEmail : SIMULATED_EMAIL;
    const access = await checkAccess(email);
    if (access === "sin_acceso") return go(request, "/panel/entrar?error=acceso");
    if (access === "config_caida") return go(request, "/panel/entrar?error=config");
    await createSession(email);
    return go(request, returnTo);
  }

  const e = env();
  if (!e.GOOGLE_OAUTH_CLIENT_ID) {
    log({ event: "panel_sin_oauth" });
    return go(request, "/panel/entrar?error=google");
  }
  const attempt = newLoginAttempt(returnTo, Date.now());
  (await cookies()).set(cookieNames().loginState, signLoginState(attempt, panelSecret()), cookieOptions(LOGIN_STATE_DURATION_MS / 1000));
  // redirect_uri sale del dominio configurado (NEXT_PUBLIC_SITE_URL), nunca del Host del pedido.
  return NextResponse.redirect(authorizationUrl({ clientId: e.GOOGLE_OAUTH_CLIENT_ID, redirectUri: redirectUri(SITE_URL), state: attempt.state, challenge: attempt.challenge }), 303);
}
