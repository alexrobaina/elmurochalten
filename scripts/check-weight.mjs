// Control de peso de la portada (AD-17): como mucho 2 MB transferidos en la primera carga.
// Se mide sobre el build (.next), sin navegador, con una cota alta:
//   HTML, CSS y JS en gzip; fuentes woff2 que nombra el CSS (todos los subsets); fotos sin loading="lazy"
//   en su variante AVIF más ancha; y los chunks de movimiento (GSAP, Lenis) que se cargan después del contenido.
// Uso: node scripts/check-weight.mjs   (después de npm run build)
import fs from "node:fs";
import path from "node:path";
import zlib from "node:zlib";

const CAP = 2 * 1024 * 1024;
const NEXT = path.resolve(".next");
const PUBLIC = path.resolve("public");
const PAGES = { "/": "index.html", "/en": "en.html", "/fr": "fr.html" };

const gz = (buf) => zlib.gzipSync(buf, { level: 9 }).length;
const kb = (n) => `${(n / 1024).toFixed(1)} KB`;

function fileOf(url) {
  const clean = decodeURIComponent(url.split("?")[0]);
  if (clean.startsWith("/_next/")) return path.join(NEXT, clean.slice("/_next/".length));
  return path.join(PUBLIC, clean);
}

let fail = false;
for (const [path, file] of Object.entries(PAGES)) {
  const htmlPath = path.join(NEXT, "server/app", file);
  if (!fs.existsSync(htmlPath)) {
    console.error(`✗ Falta ${htmlPath}. Corré npm run build primero.`);
    process.exit(1);
  }
  const html = fs.readFileSync(htmlPath, "utf8");
  const parts = { html: gz(Buffer.from(html)), css: 0, js: 0, sources: 0, photos: 0, motion: 0 };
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
    if (css) for (const f of css.toString().matchAll(/url\(([^)]+\.woff2)\)/g)) add("fuentes", new URL(f[1].replace(/["']/g, ""), `http://x${m[1]}`).pathname, false);
  }
  for (const m of html.matchAll(/<link[^>]+href="([^"]+\.woff2)"/g)) add("fuentes", m[1], false);
  for (const m of html.matchAll(/<script[^>]+src="([^"]+)"/g)) add("js", m[1], true);

  for (const m of html.matchAll(/<picture\b[\s\S]*?<\/picture>/g)) {
    const block = m[0];
    if (/loading="lazy"/.test(block)) continue;
    const avif = /<source type="image\/avif" srcSet="([^"]+)"/.exec(block)?.[1];
    const candidates = (avif ?? /src="([^"]+)"/.exec(block)?.[1] ?? "").split(",").map((c) => c.trim().split(" ")[0]).filter(Boolean);
    const largest = candidates[candidates.length - 1];
    if (largest) add("fotos", largest, false);
  }

  // Chunks del movimiento (import() diferido): se buscan por contenido.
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
  console.log(`${ok ? "✓" : "✗"} ${path.padEnd(4)} ${kb(total)} de ${kb(CAP)}  (${detail})`);
}
process.exit(fail ? 1 : 0);
