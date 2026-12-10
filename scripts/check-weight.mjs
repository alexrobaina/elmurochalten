// Home page weight check (AD-17): at most 2 MB transferred on first load.
// Measured on the build (.next), without a browser, as an upper bound:
//   HTML, CSS and JS gzipped; woff2 fonts named by the CSS (all subsets); photos without loading="lazy"
//   in their widest AVIF variant; and the motion chunks (GSAP, Lenis) loaded after the content.
// Every locale's home (AD-9). A language switched off at build time is prerendered as a 404 and isn't measured: build
// with all eight on to measure them (DATA_SOURCE=local LOCAL_IDIOMAS=es,en,fr,de,pt,zh,ru,he npm run build).
// Usage: node scripts/check-weight.mjs   (after npm run build)
import fs from "node:fs";
import path from "node:path";
import zlib from "node:zlib";

const CAP = 2 * 1024 * 1024;
const NEXT = path.resolve(".next");
const PUBLIC = path.resolve("public");
const PAGES = { "/": "index.html", "/en": "en.html", "/fr": "fr.html", "/de": "de.html", "/pt": "pt.html", "/zh": "zh.html", "/ru": "ru.html", "/he": "he.html" };

/** A prerendered 404 (a switched-off language's home), from the .meta next to the HTML. */
function isNotFound(htmlPath) {
  try {
    return JSON.parse(fs.readFileSync(htmlPath.replace(/\.html$/, ".meta"), "utf8")).status === 404;
  } catch {
    return false;
  }
}

const gz = (buf) => zlib.gzipSync(buf, { level: 9 }).length;
const kb = (n) => `${(n / 1024).toFixed(1)} KB`;

function fileOf(url) {
  const clean = decodeURIComponent(url.split("?")[0]);
  if (clean.startsWith("/_next/")) return path.join(NEXT, clean.slice("/_next/".length));
  return path.join(PUBLIC, clean);
}

let fail = false;
for (const [route, file] of Object.entries(PAGES)) {
  const htmlPath = path.join(NEXT, "server/app", file);
  if (!fs.existsSync(htmlPath)) {
    console.error(`✗ ${htmlPath} is missing. Run npm run build first.`);
    process.exit(1);
  }
  if (isNotFound(htmlPath)) {
    console.log(`- ${route.padEnd(4)} switched off in this build (404): not measured`);
    continue;
  }
  const html = fs.readFileSync(htmlPath, "utf8");
  const parts = { html: gz(Buffer.from(html)), css: 0, js: 0, fonts: 0, photos: 0, motion: 0 };
  const seen = new Set();
  const add = (type, url, compress) => {
    if (seen.has(url)) return;
    seen.add(url);
    const f = fileOf(url);
    if (!fs.existsSync(f)) return;
    const buf = fs.readFileSync(f);
    parts[type] += compress ? gz(buf) : buf.length;
    return buf;
  };

  for (const m of html.matchAll(/<link[^>]+rel="stylesheet"[^>]+href="([^"]+)"/g)) {
    const css = add("css", m[1], true);
    if (css) for (const f of css.toString().matchAll(/url\(([^)]+\.woff2)\)/g)) add("fonts", new URL(f[1].replace(/["']/g, ""), `http://x${m[1]}`).pathname, false);
  }
  for (const m of html.matchAll(/<link[^>]+href="([^"]+\.woff2)"/g)) add("fonts", m[1], false);
  for (const m of html.matchAll(/<script[^>]+src="([^"]+)"/g)) add("js", m[1], true);

  for (const m of html.matchAll(/<picture\b[\s\S]*?<\/picture>/g)) {
    const block = m[0];
    if (/loading="lazy"/.test(block)) continue;
    const avif = /<source type="image\/avif" srcSet="([^"]+)"/.exec(block)?.[1];
    const candidates = (avif ?? /src="([^"]+)"/.exec(block)?.[1] ?? "").split(",").map((c) => c.trim().split(" ")[0]).filter(Boolean);
    const largest = candidates[candidates.length - 1];
    if (largest) add("photos", largest, false);
  }

  // Motion chunks (deferred import()): found by content.
  const chunks = path.join(NEXT, "static/chunks");
  for (const f of fs.readdirSync(chunks, { recursive: true })) {
    if (!String(f).endsWith(".js")) continue;
    const url = `/_next/static/chunks/${f}`;
    if (seen.has(url)) continue;
    const buf = fs.readFileSync(path.join(chunks, String(f)));
    const s = buf.toString();
    if (/ScrollTrigger|lenis-smooth|GreenSock/.test(s)) {
      seen.add(url);
      parts.motion += gz(buf);
    }
  }

  const total = Object.values(parts).reduce((a, b) => a + b, 0);
  const ok = total <= CAP;
  fail ||= !ok;
  const detail = Object.entries(parts).map(([k, v]) => `${k} ${kb(v)}`).join(" · ");
  console.log(`${ok ? "✓" : "✗"} ${route.padEnd(4)} ${kb(total)} of ${kb(CAP)}  (${detail})`);
}
process.exit(fail ? 1 : 0);
