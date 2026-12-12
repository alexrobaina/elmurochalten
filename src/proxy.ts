import { NextResponse, type NextRequest } from "next/server";

// Unknown routes → the locale's not-found (AD-9), with a 404 status and the content in the HTML (no JS).
// /en/…, /fr/…, /de/… (every locale but Spanish) go to their locale's; everything else, to the Spanish one. A switched-off
// language's not-found page speaks Spanish (src/components/LocalePages.tsx).
//
// Why: with one root layout per locale, notFound() ships as an empty HTML that the browser fills in,
// and a rewrite to a static page keeps that page's 200. So the proxy fetches the locale's static
// page (/no-encontrada, /en/no-encontrada, /de/no-encontrada…) and serves it with a 404.
const MARK = "x-el-muro-not-found";

export async function proxy(request: NextRequest) {
  if (request.headers.get(MARK)) return NextResponse.next();
  const locale = /^\/(en|fr|de|pt|zh|ru|he)(\/|$)/.exec(request.nextUrl.pathname)?.[1];
  const destination = new URL(locale ? `/${locale}/no-encontrada` : "/no-encontrada", request.nextUrl.origin);
  try {
    const headers = new Headers({ [MARK]: "1", accept: "text/html" });
    // For protected Vercel previews.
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
  // Everything that isn't a known page or file. Each locale's home (`/`, `/en`, `/fr`, `/de`, `/pt`, `/zh`, `/ru`, `/he`, and
  // their server actions) doesn't go through here (a switched-off one answers 404 from its page, AD-9), nor does each
  // locale's menu page (`/carta`, `/en/carta`… `/he/carta`), nor each
  // locale's booking page (`/reserva/{id}`, `/en/reserva/{id}`… `/he/reserva/{id}`),
  // nor the panel (`/panel`, `/panel/…`), which has its own root layout and its own not-found, nor the dish photos
  // uploaded in development (`/uploads-local/…`, AD-21).
  matcher: ["/((?!_next/|img/|uploads-local/|en$|fr$|de$|pt$|zh$|ru$|he$|panel$|panel/|carta$|(?:en|fr|de|pt|zh|ru|he)/carta$|reserva/[^/]+$|(?:en|fr|de|pt|zh|ru|he)/reserva/[^/]+$|og\\.jpg$|favicon\\.svg$|robots\\.txt$|sitemap\\.xml$).+)"],
};
