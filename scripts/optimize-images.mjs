// Genera las fotos del sitio en AVIF + WebP en varios anchos, más un placeholder difuso (AD-17)
// y un JPEG de 600 px para los mails (AD-6).
// Uso: npm run images   (lee fotos/*.jpg, escribe public/img y src/content/images.generated.json)
// Las variantes al día no se vuelven a generar: solo las que faltan o son más viejas que su original
// (por ejemplo, cuando la sesión real reemplaza una foto con el mismo nombre). Corre antes de cada build.
import fs from "node:fs";
import path from "node:path";
import sharp from "sharp";

const SRC = path.resolve("fotos");
const OUT = path.resolve("public/img");
const JSON_OUT = path.resolve("src/content/images.generated.json");
const WIDTHS = [480, 800, 1200, 1600];
const MAX = 1600;

/** Hay que (re)generar `salida` si no existe o si el original es más nuevo. */
const vieja = (salida, original) => !fs.existsSync(salida) || fs.statSync(salida).mtimeMs < fs.statSync(original).mtimeMs;

fs.mkdirSync(OUT, { recursive: true });
const archivos = fs.readdirSync(SRC).filter((f) => /\.(jpe?g|png|webp)$/i.test(f)).sort();
const manifest = {};

for (const archivo of archivos) {
  const file = path.join(SRC, archivo);
  const id = path.parse(archivo).name;
  const meta = await sharp(file).rotate().metadata();
  const scale = Math.min(1, MAX / meta.width);
  const width = Math.round(meta.width * scale);
  const height = Math.round(meta.height * scale);
  const widths = [...new Set(WIDTHS.filter((w) => w < width).concat(width))];
  for (const w of widths) {
    const base = path.join(OUT, `${id}-${w}`);
    const resized = () => sharp(file).rotate().resize(w).sharpen({ sigma: w < 1000 ? 0.6 : 0.4 });
    if (vieja(`${base}.avif`, file)) await resized().avif({ quality: 50, effort: 6, chromaSubsampling: "4:2:0" }).toFile(`${base}.avif`);
    if (vieja(`${base}.webp`, file)) await resized().webp({ quality: 72, smartSubsample: true, effort: 6 }).toFile(`${base}.webp`);
  }
  // JPEG de 600 px para los mails (AD-6: la foto de la mesa compartida va con URL absoluta).
  const jpg = path.join(OUT, `${id}-600.jpg`);
  if (vieja(jpg, file)) await sharp(file).rotate().resize(Math.min(600, width)).jpeg({ quality: 78, mozjpeg: true }).toFile(jpg);
  const blur = await sharp(file).rotate().resize(24).blur(1.2).webp({ quality: 40 }).toBuffer();
  manifest[id] = { width, height, widths, blur: `data:image/webp;base64,${blur.toString("base64")}` };
  console.log(`✓ ${id} (${width}×${height}) → ${widths.join(", ")}`);
}

fs.writeFileSync(JSON_OUT, JSON.stringify(manifest, null, 2) + "\n");

// Imagen para compartir (Open Graph), 1200 × 630, con la foto del salón (de El Muro).
const og = path.resolve("public/og.jpg");
if (vieja(og, path.join(SRC, "salon.jpg"))) {
  const capa = Buffer.from(`<svg xmlns="http://www.w3.org/2000/svg" width="1200" height="630">
  <defs><linearGradient id="g" x1="0" y1="0" x2="0" y2="1"><stop offset="0.3" stop-color="#0A1813" stop-opacity="0"/><stop offset="1" stop-color="#0A1813" stop-opacity="0.9"/></linearGradient></defs>
  <rect width="1200" height="630" fill="url(#g)"/>
  <g transform="translate(64 470) scale(0.9)"><path d="M14 116 C14 56 34 18 74 8" fill="none" stroke="#A7A57E" stroke-width="22" stroke-linecap="round"/><path d="M30 116 C30 66 46 34 78 22" fill="none" stroke="#3A7C97" stroke-width="9" stroke-linecap="round"/></g>
  <text x="170" y="560" font-family="Georgia, serif" font-size="80" fill="#EFE8DA">el Muro</text>
  <text x="172" y="596" font-family="Arial, sans-serif" font-size="18" letter-spacing="5" fill="#E3A465">FONDA GOURMET · EL CHALTÉN</text>
</svg>`);
  await sharp(path.join(SRC, "salon.jpg")).resize(1200, 630, { fit: "cover" }).composite([{ input: capa }]).jpeg({ quality: 82 }).toFile(og);
  console.log("✓ og.jpg");
}
