// Empieza el login de Google (AD-8): OIDC con código, `state` y PKCE. state, verifier y la ruta de vuelta van en
// una cookie temporal firmada (httpOnly, SameSite=Lax, 10 min). En una máquina de desarrollo con datos de
// ejemplo y sin cliente OAuth, el login es simulado.
import { cookies } from "next/headers";
import { NextResponse, type NextRequest } from "next/server";
import { firmarTemporal, nuevoIntento, redirectUri, urlAutorizacion, vueltaSegura, DURACION_TEMPORAL_MS } from "@/features/panel/session";
import { env, esLocalSinHost } from "@/lib/env";
import { log } from "@/lib/log";
import { crearSesion, loginSimulado, MAIL_SIMULADO, nombresCookie, opcionesCookie, revisarAcceso, secretoPanel } from "@/lib/panel/session";
import { SITE_URL } from "@/lib/site-url";

const ir = (request: NextRequest, ruta: string) => NextResponse.redirect(new URL(ruta, request.nextUrl.origin), 303);

export async function GET(request: NextRequest) {
  // La cookie temporal es `__Host-`: solo vuelve al mismo host. Si el login empezó en otro (www y sin www), se
  // empieza de nuevo en el dominio configurado, que es adonde Google manda el callback.
  if (!esLocalSinHost(env())) {
    const canonico = new URL(SITE_URL).origin;
    if (request.nextUrl.origin !== canonico) return NextResponse.redirect(new URL(`${request.nextUrl.pathname}${request.nextUrl.search}`, canonico), 307);
  }
  const vuelta = vueltaSegura(request.nextUrl.searchParams.get("vuelta"));

  if (loginSimulado()) {
    const pedido = (request.nextUrl.searchParams.get("email") ?? "").trim().toLowerCase();
    const email = /^[^\s@]+@[^\s@]+$/.test(pedido) ? pedido : MAIL_SIMULADO;
    const acceso = await revisarAcceso(email);
    if (acceso === "sin_acceso") return ir(request, "/panel/entrar?error=acceso");
    if (acceso === "config_caida") return ir(request, "/panel/entrar?error=config");
    await crearSesion(email);
    return ir(request, vuelta);
  }

  const e = env();
  if (!e.GOOGLE_OAUTH_CLIENT_ID) {
    log({ evento: "panel_sin_oauth" });
    return ir(request, "/panel/entrar?error=google");
  }
  const intento = nuevoIntento(vuelta, Date.now());
  (await cookies()).set(nombresCookie().temporal, firmarTemporal(intento, secretoPanel()), opcionesCookie(DURACION_TEMPORAL_MS / 1000));
  // redirect_uri sale del dominio configurado (NEXT_PUBLIC_SITE_URL), nunca del Host del pedido.
  return NextResponse.redirect(urlAutorizacion({ clientId: e.GOOGLE_OAUTH_CLIENT_ID, redirectUri: redirectUri(SITE_URL), state: intento.state, challenge: intento.challenge }), 303);
}
