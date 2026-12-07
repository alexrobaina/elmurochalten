// Build guard (AD-11): the production build fails if "reference" photos remain (in the generated pages
// or in the src/content/images.ts manifest, from which the spreadsheet can pick them later) or draft
// texts ([…], "Demo", "boceto") remain in the generated pages. Runs after `next build`.
//   - Blocks on Vercel (VERCEL_ENV=production or preview) or with GUARDA_BORRADORES=estricta.
//   - ALLOW_DRAFT=1 lets it pass (previews until the photo shoot happens).
//   - In local builds it only warns.
// Standalone use: node scripts/draft-guard.mjs   (on the last build)
import fs from "node:fs";
import path from "node:path";
import { guardMode, manifestReferencePhotos, checkPages } from "./draft-guard-lib.mjs";

const DIR = path.resolve(".next/server/app");
const PAGES = { "/": "index.html", "/en": "en.html", "/fr": "fr.html" };

const pages = {};
for (const [route, file] of Object.entries(PAGES)) {
  const f = path.join(DIR, file);
  if (!fs.existsSync(f)) {
    console.error(`✗ Draft guard: ${path.relative(process.cwd(), f)} is missing. Did you run next build?`);
    process.exit(1);
  }
  pages[route] = fs.readFileSync(f, "utf8");
}

const inPages = checkPages(pages);
const inManifest = manifestReferencePhotos(fs.readFileSync(path.resolve("src/content/images.ts"), "utf8"));
const photos = [...new Set([...inPages.photos, ...inManifest])].sort();
const { texts } = inPages;
const { strict, allowed } = guardMode(process.env);

if (!photos.length && !texts.length) {
  console.log("✓ Draft guard: no reference photos or draft texts.");
  process.exit(0);
}

const lines = [];
if (photos.length) lines.push(`Reference photos (${photos.length}, in the pages or in src/content/images.ts): ${photos.join(", ")}`);
if (texts.length) lines.push(`Draft texts (${texts.length}):\n  - ${texts.join("\n  - ")}`);
const detail = lines.join("\n");

if (strict && !allowed) {
  console.error(`✗ Draft guard: the production build can't publish drafts (AD-11).\n${detail}\nReplace them, or use ALLOW_DRAFT=1 only on a preview.`);
  process.exit(1);
}
console.warn(`⚠ Draft guard (${allowed ? "ALLOW_DRAFT=1" : "local build"}): drafts remain.\n${detail}`);
