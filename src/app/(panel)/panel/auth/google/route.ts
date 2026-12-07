// Starts the Google login (AD-8): OIDC with code, `state` and PKCE. state, verifier and the return path go in
// a signed temporary cookie (httpOnly, SameSite=Lax, 10 min). On a dev machine with sample data and no
// OAuth client, the login is simulated.
import { cookies } from "next/headers";
import { NextResponse, type NextRequest } from "next/server";
import { signLoginState, newLoginAttempt, redirectUri, authorizationUrl, safeReturnTo, LOGIN_STATE_DURATION_MS } from "@/features/panel/session";
import { env, isLocalDevMachine } from "@/lib/env";
import { log } from "@/lib/log";
import { createSession, simulatedLogin, SIMULATED_EMAIL, cookieNames, cookieOptions, checkAccess, panelSecret } from "@/lib/panel/session";
import { SITE_URL } from "@/lib/site-url";

const go = (request: NextRequest, path: string) => NextResponse.redirect(new URL(path, request.nextUrl.origin), 303);

export async function GET(request: NextRequest) {
  // The temporary cookie is `__Host-`: it only comes back to the same host. If the login started on another one
  // (www vs. no www), it restarts on the configured domain, which is where Google sends the callback.
  if (!isLocalDevMachine(env())) {
    const canonical = new URL(SITE_URL).origin;
    if (request.nextUrl.origin !== canonical) return NextResponse.redirect(new URL(`${request.nextUrl.pathname}${request.nextUrl.search}`, canonical), 307);
  }
  const returnTo = safeReturnTo(request.nextUrl.searchParams.get("vuelta"));

  if (simulatedLogin()) {
    const requestedEmail = (request.nextUrl.searchParams.get("email") ?? "").trim().toLowerCase();
    const email = /^[^\s@]+@[^\s@]+$/.test(requestedEmail) ? requestedEmail : SIMULATED_EMAIL;
    const access = await checkAccess(email);
    if (access === "no_access") return go(request, "/panel/entrar?error=acceso");
    if (access === "config_down") return go(request, "/panel/entrar?error=config");
    await createSession(email);
    return go(request, returnTo);
  }

  const e = env();
  if (!e.GOOGLE_OAUTH_CLIENT_ID) {
    log({ event: "panel_no_oauth" });
    return go(request, "/panel/entrar?error=google");
  }
  const attempt = newLoginAttempt(returnTo, Date.now());
  (await cookies()).set(cookieNames().loginState, signLoginState(attempt, panelSecret()), cookieOptions(LOGIN_STATE_DURATION_MS / 1000));
  // redirect_uri comes from the configured domain (NEXT_PUBLIC_SITE_URL), never from the request's Host.
  return NextResponse.redirect(authorizationUrl({ clientId: e.GOOGLE_OAUTH_CLIENT_ID, redirectUri: redirectUri(SITE_URL), state: attempt.state, challenge: attempt.challenge }), 303);
}
