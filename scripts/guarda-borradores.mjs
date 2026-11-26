// Guarda de build (AD-11): el build de producción falla si quedan fotos de "referencia" (en las páginas
// generadas o en el manifiesto src/content/images.ts, de donde la planilla puede elegirlas después) o textos
// de borrador ([…], "Demo", "boceto") en las páginas generadas. Corre después de `next build`.
//   - Bloquea en Vercel (VERCEL_ENV=production o preview) o con GUARDA_BORRADORES=estricta.
//   - ALLOW_DRAFT=1 la deja pasar (previews mientras no esté la sesión de fotos).
//   - En builds locales solo avisa.
// Uso suelto: node scripts/guarda-borradores.mjs   (sobre el último build)
import fs from "node:fs";
import path from "node:path";
import { modoGuarda, referenciasDelManifiesto, revisarPaginas } from "./guarda-lib.mjs";

const DIR = path.resolve(".next/server/app");
const PAGINAS = { "/": "index.html", "/en": "en.html", "/fr": "fr.html" };

const paginas = {};
for (const [ruta, archivo] of Object.entries(PAGINAS)) {
  const f = path.join(DIR, archivo);
  if (!fs.existsSync(f)) {
    console.error(`✗ Guarda: falta ${path.relative(process.cwd(), f)}. ¿Corriste next build?`);
    process.exit(1);
  }
  paginas[ruta] = fs.readFileSync(f, "utf8");
}

const enPaginas = revisarPaginas(paginas);
const enManifiesto = referenciasDelManifiesto(fs.readFileSync(path.resolve("src/content/images.ts"), "utf8"));
const fotos = [...new Set([...enPaginas.fotos, ...enManifiesto])].sort();
const { textos } = enPaginas;
const { estricta, permitido } = modoGuarda(process.env);

if (!fotos.length && !textos.length) {
  console.log("✓ Guarda de borradores: sin fotos de referencia ni textos de borrador.");
  process.exit(0);
}

const lineas = [];
if (fotos.length) lineas.push(`Fotos de referencia (${fotos.length}, en las páginas o en src/content/images.ts): ${fotos.join(", ")}`);
if (textos.length) lineas.push(`Textos de borrador (${textos.length}):\n  - ${textos.join("\n  - ")}`);
const detalle = lineas.join("\n");

if (estricta && !permitido) {
  console.error(`✗ Guarda de borradores: el build de producción no puede publicar borradores (AD-11).\n${detalle}\nReemplazalos, o usá ALLOW_DRAFT=1 solo en un preview.`);
  process.exit(1);
}
console.warn(`⚠ Guarda de borradores (${permitido ? "ALLOW_DRAFT=1" : "build local"}): quedan borradores.\n${detalle}`);
