import { NextResponse, type NextRequest } from "next/server";

// Rutas desconocidas → not-found del idioma (AD-9), con estado 404 y el contenido en el HTML (sin JS).
// /en/… y /fr/… van al de su idioma; el resto, al español.
//
// Por qué así: con un layout raíz por idioma, notFound() sale como un HTML vacío que arma el navegador,
// y un rewrite a una página estática conserva el 200 de esa página. Entonces el proxy trae la página
// estática del idioma (/no-encontrada, /en/no-encontrada, /fr/no-encontrada) y la responde con 404.
const MARK = "x-el-muro-no-encontrada";

export async function proxy(request: NextRequest) {
  if (request.headers.get(MARK)) return NextResponse.next();
  const locale = /^\/(en|fr)(\/|$)/.exec(request.nextUrl.pathname)?.[1];
  const destination = new URL(locale ? `/${locale}/no-encontrada` : "/no-encontrada", request.nextUrl.origin);
  try {
    const headers = new Headers({ [MARK]: "1", accept: "text/html" });
    // Para previews protegidos de Vercel.
    for (const h of ["cookie", "x-vercel-protection-bypass", "authorization"]) {
      const v = request.headers.get(h);
      if (v) headers.set(h, v);
    }
    const r = await fetch(destination, { headers, signal: AbortSignal.timeout(3000) });
    if (!r.ok) throw new Error(String(r.status));
    return new NextResponse(r.body, {
      status: 404,
      headers: { "content-type": "text/html; charset=utf-8", "cache-control": "public, max-age=0, must-revalidate" },
    });
  } catch {
    return NextResponse.rewrite(destination);
  }
}

export const config = {
  // Todo lo que no es una página o un archivo conocido. `/`, `/en` y `/fr` (y sus server actions) no pasan por acá,
  // ni la página de la reserva de cada idioma (`/reserva/{id}`, `/en/reserva/{id}`, `/fr/reserva/{id}`),
  // ni el panel (`/panel`, `/panel/…`), que tiene su layout raíz y su propio not-found.
  matcher: ["/((?!_next/|img/|en$|fr$|panel$|panel/|reserva/[^/]+$|en/reserva/[^/]+$|fr/reserva/[^/]+$|og\\.jpg$|favicon\\.svg$|robots\\.txt$|sitemap\\.xml$).+)"],
};
