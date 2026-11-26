// Control de peso de la portada (AD-17): como mucho 2 MB transferidos en la primera carga.
// Se mide sobre el build (.next), sin navegador, con una cota alta:
//   HTML, CSS y JS en gzip; fuentes woff2 que nombra el CSS (todos los subsets); fotos sin loading="lazy"
//   en su variante AVIF más ancha; y los chunks de movimiento (GSAP, Lenis) que se cargan después del contenido.
// Uso: node scripts/check-weight.mjs   (después de npm run build)
import fs from "node:fs";
import path from "node:path";
import zlib from "node:zlib";

const TOPE = 2 * 1024 * 1024;
const NEXT = path.resolve(".next");
const PUBLIC = path.resolve("public");
const PAGINAS = { "/": "index.html", "/en": "en.html", "/fr": "fr.html" };

const gz = (buf) => zlib.gzipSync(buf, { level: 9 }).length;
const kb = (n) => `${(n / 1024).toFixed(1)} KB`;

function archivoDe(url) {
  const limpio = decodeURIComponent(url.split("?")[0]);
  if (limpio.startsWith("/_next/")) return path.join(NEXT, limpio.slice("/_next/".length));
  return path.join(PUBLIC, limpio);
}

let falla = false;
for (const [ruta, archivo] of Object.entries(PAGINAS)) {
  const htmlPath = path.join(NEXT, "server/app", archivo);
  if (!fs.existsSync(htmlPath)) {
    console.error(`✗ Falta ${htmlPath}. Corré npm run build primero.`);
    process.exit(1);
  }
  const html = fs.readFileSync(htmlPath, "utf8");
  const partes = { html: gz(Buffer.from(html)), css: 0, js: 0, fuentes: 0, fotos: 0, movimiento: 0 };
  const vistos = new Set();
  const sumar = (tipo, url, comprimir) => {
    if (vistos.has(url)) return;
    vistos.add(url);
    const f = archivoDe(url);
    if (!fs.existsSync(f)) return;
    const buf = fs.readFileSync(f);
    partes[tipo] += comprimir ? gz(buf) : buf.length;
    return buf;
  };

  for (const m of html.matchAll(/<link[^>]+rel="stylesheet"[^>]+href="([^"]+)"/g)) {
    const css = sumar("css", m[1], true);
    if (css) for (const f of css.toString().matchAll(/url\(([^)]+\.woff2)\)/g)) sumar("fuentes", new URL(f[1].replace(/["']/g, ""), `http://x${m[1]}`).pathname, false);
  }
  for (const m of html.matchAll(/<link[^>]+href="([^"]+\.woff2)"/g)) sumar("fuentes", m[1], false);
  for (const m of html.matchAll(/<script[^>]+src="([^"]+)"/g)) sumar("js", m[1], true);

  for (const m of html.matchAll(/<picture\b[\s\S]*?<\/picture>/g)) {
    const bloque = m[0];
    if (/loading="lazy"/.test(bloque)) continue;
    const avif = /<source type="image\/avif" srcSet="([^"]+)"/.exec(bloque)?.[1];
    const candidatos = (avif ?? /src="([^"]+)"/.exec(bloque)?.[1] ?? "").split(",").map((c) => c.trim().split(" ")[0]).filter(Boolean);
    const mayor = candidatos[candidatos.length - 1];
    if (mayor) sumar("fotos", mayor, false);
  }

  // Chunks del movimiento (import() diferido): se buscan por contenido.
  const chunks = path.join(NEXT, "static/chunks");
  for (const f of fs.readdirSync(chunks, { recursive: true })) {
    if (!String(f).endsWith(".js")) continue;
    const url = `/_next/static/chunks/${f}`;
    if (vistos.has(url)) continue;
    const buf = fs.readFileSync(path.join(chunks, String(f)));
    const s = buf.toString();
    if (/ScrollTrigger|lenis-smooth|GreenSock/.test(s)) {
      vistos.add(url);
      partes.movimiento += gz(buf);
    }
  }

  const total = Object.values(partes).reduce((a, b) => a + b, 0);
  const ok = total <= TOPE;
  falla ||= !ok;
  const detalle = Object.entries(partes).map(([k, v]) => `${k} ${kb(v)}`).join(" · ");
  console.log(`${ok ? "✓" : "✗"} ${ruta.padEnd(4)} ${kb(total)} de ${kb(TOPE)}  (${detalle})`);
}
process.exit(falla ? 1 : 0);
