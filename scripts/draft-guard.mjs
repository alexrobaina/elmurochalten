// Guarda de build (AD-11): el build de producción falla si quedan fotos de "referencia" (en las páginas
// generadas o en el manifiesto src/content/images.ts, de donde la planilla puede elegirlas después) o textos
// de borrador ([…], "Demo", "boceto") en las páginas generadas. Corre después de `next build`.
//   - Bloquea en Vercel (VERCEL_ENV=production o preview) o con GUARDA_BORRADORES=estricta.
//   - ALLOW_DRAFT=1 la deja pasar (previews mientras no esté la sesión de fotos).
//   - En builds locales solo avisa.
// Uso suelto: node scripts/draft-guard.mjs   (sobre el último build)
import fs from "node:fs";
import path from "node:path";
import { guardMode, manifestReferencePhotos, checkPages } from "./draft-guard-lib.mjs";

const DIR = path.resolve(".next/server/app");
const PAGES = { "/": "index.html", "/en": "en.html", "/fr": "fr.html" };

const pages = {};
for (const [path, file] of Object.entries(PAGES)) {
  const f = path.join(DIR, file);
  if (!fs.existsSync(f)) {
    console.error(`✗ Guarda: falta ${path.relative(process.cwd(), f)}. ¿Corriste next build?`);
    process.exit(1);
  }
  pages[path] = fs.readFileSync(f, "utf8");
}

const inPages = checkPages(pages);
const inManifest = manifestReferencePhotos(fs.readFileSync(path.resolve("src/content/images.ts"), "utf8"));
const photos = [...new Set([...inPages.photos, ...inManifest])].sort();
const { texts } = inPages;
const { strict, allowed } = guardMode(process.env);

if (!photos.length && !texts.length) {
  console.log("✓ Guarda de borradores: sin fotos de referencia ni textos de borrador.");
  process.exit(0);
}

const lines = [];
if (photos.length) lines.push(`Fotos de referencia (${photos.length}, en las páginas o en src/content/images.ts): ${photos.join(", ")}`);
if (texts.length) lines.push(`Textos de borrador (${texts.length}):\n  - ${texts.join("\n  - ")}`);
const detail = lines.join("\n");

if (strict && !allowed) {
  console.error(`✗ Guarda de borradores: el build de producción no puede publicar borradores (AD-11).\n${detail}\nReemplazalos, o usá ALLOW_DRAFT=1 solo en un preview.`);
  process.exit(1);
}
console.warn(`⚠ Guarda de borradores (${allowed ? "ALLOW_DRAFT=1" : "build local"}): quedan borradores.\n${detail}`);
