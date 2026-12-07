// Build guard (AD-11): the production build fails if "reference" photos remain (in the generated pages
// or in the src/content/images.ts manifest, from which the spreadsheet can pick them later) or draft
// texts ([…], "Demo", "boceto") remain in the generated pages. Runs after `next build`.
//   - Blocks on Vercel (VERCEL_ENV=production or preview) or with GUARDA_BORRADORES=estricta.
//   - ALLOW_DRAFT=1 lets it pass (previews until the photo shoot happens).
//   - In local builds it only warns.
// Standalone use: node scripts/draft-guard.mjs   (on the last build)
import fs from "node:fs";
import path from "node:path";
import { guardMode, manifestReferencePhotos, checkPages, findPageFile } from "./draft-guard-lib.mjs";

const NEXT_DIR = path.resolve(".next");
const PAGES = { "/": "index.html", "/en": "en.html", "/fr": "fr.html" };
const { strict, allowed } = guardMode(process.env);

const pages = {};
const missing = [];
for (const [route, file] of Object.entries(PAGES)) {
  const f = findPageFile(NEXT_DIR, file);
  if (f) pages[route] = fs.readFileSync(f, "utf8");
  else missing.push(route);
}
if (!fs.existsSync(NEXT_DIR)) {
  console.error("✗ Draft guard: .next is missing. Did you run next build?");
  process.exit(1);
}
// Some builders (Vercel's Next.js builder) don't leave the prerendered HTML in .next. The manifest check
// below still catches every reference photo; draft texts can only be checked in the pages, so a strict
// build without ALLOW_DRAFT fails rather than publish unchecked pages.
if (missing.length) {
  const note = `couldn't find the generated HTML for ${missing.join(", ")}; draft texts in those pages weren't checked.`;
  if (strict && !allowed) {
    console.error(`✗ Draft guard: ${note}\nSet ALLOW_DRAFT=1 to deploy anyway, or check the pages in a local build (npm run build).`);
    process.exit(1);
  }
  console.warn(`⚠ Draft guard: ${note}`);
}

const inPages = checkPages(pages);
const inManifest = manifestReferencePhotos(fs.readFileSync(path.resolve("src/content/images.ts"), "utf8"));
const photos = [...new Set([...inPages.photos, ...inManifest])].sort();
const { texts } = inPages;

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
