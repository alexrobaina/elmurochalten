import type { NextConfig } from "next";
import { PHASE_PRODUCTION_BUILD } from "next/constants";
import { site } from "./src/content/site";

// Dirección pública del sitio, fijada en el build para que servidor y navegador usen la misma:
// NEXT_PUBLIC_SITE_URL (dominio propio) → dominio de producción de Vercel → localhost.
const siteUrl = (
  process.env.NEXT_PUBLIC_SITE_URL ||
  (process.env.VERCEL_PROJECT_PRODUCTION_URL ? `https://${process.env.VERCEL_PROJECT_PRODUCTION_URL}` : "") ||
  "http://localhost:3000"
).replace(/\/+$/, "");

// Sin `output: "export"`: el sitio corre en Vercel con server actions y caché por tags (AD-10).
const nextConfig: NextConfig = {
  cacheComponents: true,
  partialPrefetching: true,
  poweredByHeader: false,
  // Temporadas desde que abrió El Muro, fijadas al compilar (src/content/site.ts).
  env: { NEXT_PUBLIC_SITE_URL: siteUrl, EL_MURO_TEMPORADAS: String(new Date().getFullYear() - site.openedIn) },
  // googleapis es grande: se deja fuera del bundle del servidor.
  serverExternalPackages: ["googleapis"],
  // Dish photos uploaded from the panel (AD-21): the browser shrinks them to ≤ 2000 px (≈ 1 MB) and the server accepts up
  // to 4 MB, under Vercel's 4.5 MB function body.
  experimental: { serverActions: { bodySizeLimit: "4mb" } },
};

// Marca el build para el adaptador de Sheets: sin planilla y sin caché previa, durante el build la página
// sale sin carta y con aviso; en ejecución se conserva la última versión generada (src/adapters/sheets/fallback.ts).
export default function config(phase: string): NextConfig {
  if (phase === PHASE_PRODUCTION_BUILD) process.env.EL_MURO_FASE_BUILD = "1";
  return nextConfig;
}
