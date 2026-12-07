// Vuelta del login de Google (AD-8): verifica `state` con la cookie temporal (que se borra acá), cambia el código
// por el id_token con PKCE, valida aud, iss, exp y email_verified, y revisa la lista de mails. Fuera de la
// lista, no se crea la cookie de sesión.
import { cookies } from "next/headers";
import { NextResponse, type NextRequest } from "next/server";
import { intercambiarCodigo, redirectUri, validarIdToken, verificarTemporal } from "@/features/panel/session";
import { env } from "@/lib/env";
import { log } from "@/lib/log";
import { crearSesion, nombresCookie, opcionesCookie, revisarAcceso, secretoPanel } from "@/lib/panel/session";
import { SITE_URL } from "@/lib/site-url";

const ir = (request: NextRequest, ruta: string) => NextResponse.redirect(new URL(ruta, request.nextUrl.origin), 303);

export async function GET(request: NextRequest) {
  const jar = await cookies();
  const nombre = nombresCookie().temporal;
  const temporal = verificarTemporal(jar.get(nombre)?.value, secretoPanel(), Date.now());
  // Borrada en el callback. Con los mismos atributos (Secure, Path=/), que `__Host-` exige también para borrarla.
  jar.set(nombre, "", opcionesCookie(0));

  const q = request.nextUrl.searchParams;
  const code = q.get("code");
  const e = env();
  if (!temporal || !code || q.get("error") || q.get("state") !== temporal.state || !e.GOOGLE_OAUTH_CLIENT_ID || !e.GOOGLE_OAUTH_CLIENT_SECRET) {
    log({ evento: "panel_login_rechazado", motivo: !temporal ? "sin_cookie" : q.get("error") ? "google" : "state" });
    return ir(request, "/panel/entrar?error=google");
  }

  const token = await intercambiarCodigo({
    code,
    verifier: temporal.verifier,
    clientId: e.GOOGLE_OAUTH_CLIENT_ID,
    clientSecret: e.GOOGLE_OAUTH_CLIENT_SECRET,
    redirectUri: redirectUri(SITE_URL),
  });
  if (!token.ok) {
    log({ evento: "panel_login_rechazado", motivo: token.error });
    return ir(request, "/panel/entrar?error=google");
  }
  const id = validarIdToken(token.idToken, e.GOOGLE_OAUTH_CLIENT_ID, Date.now());
  if (!id.ok) {
    log({ evento: "panel_login_rechazado", motivo: id.error });
    return ir(request, "/panel/entrar?error=google");
  }
  const acceso = await revisarAcceso(id.email);
  if (acceso === "sin_acceso") return ir(request, "/panel/entrar?error=acceso");
  if (acceso === "config_caida") return ir(request, "/panel/entrar?error=config");
  await crearSesion(id.email);
  log({ evento: "panel_login" });
  return ir(request, temporal.vuelta);
}
