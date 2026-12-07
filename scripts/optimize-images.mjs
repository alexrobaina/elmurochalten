// Generates the site photos as AVIF + WebP in several widths, plus a blurred placeholder (AD-17)
// and a 600 px JPEG for emails (AD-6).
// Usage: npm run images   (reads fotos/*.jpg, writes public/img and src/content/images.generated.json)
// Up-to-date variants aren't regenerated: only missing ones or ones older than their original
// (for example, when the real shoot replaces a photo with the same name). Runs before every build.
import fs from "node:fs";
import path from "node:path";
import sharp from "sharp";

const SRC = path.resolve("fotos");
const OUT = path.resolve("public/img");
const JSON_OUT = path.resolve("src/content/images.generated.json");
const WIDTHS = [480, 800, 1200, 1600];
const MAX = 1600;

/** `output` must be (re)generated if it doesn't exist or the original is newer. */
const old = (output, original) => !fs.existsSync(output) || fs.statSync(output).mtimeMs < fs.statSync(original).mtimeMs;

fs.mkdirSync(OUT, { recursive: true });
const fileNames = fs.readdirSync(SRC).filter((f) => /\.(jpe?g|png|webp)$/i.test(f)).sort();
const manifest = {};

for (const fileName of fileNames) {
  const file = path.join(SRC, fileName);
  const id = path.parse(fileName).name;
  const meta = await sharp(file).rotate().metadata();
  const scale = Math.min(1, MAX / meta.width);
  const width = Math.round(meta.width * scale);
  const height = Math.round(meta.height * scale);
  const widths = [...new Set(WIDTHS.filter((w) => w < width).concat(width))];
  for (const w of widths) {
    const base = path.join(OUT, `${id}-${w}`);
    const resized = () => sharp(file).rotate().resize(w).sharpen({ sigma: w < 1000 ? 0.6 : 0.4 });
    if (old(`${base}.avif`, file)) await resized().avif({ quality: 50, effort: 6, chromaSubsampling: "4:2:0" }).toFile(`${base}.avif`);
    if (old(`${base}.webp`, file)) await resized().webp({ quality: 72, smartSubsample: true, effort: 6 }).toFile(`${base}.webp`);
  }
  // 600 px JPEG for emails (AD-6: the shared table photo goes with an absolute URL).
  const jpg = path.join(OUT, `${id}-600.jpg`);
  if (old(jpg, file)) await sharp(file).rotate().resize(Math.min(600, width)).jpeg({ quality: 78, mozjpeg: true }).toFile(jpg);
  const blur = await sharp(file).rotate().resize(24).blur(1.2).webp({ quality: 40 }).toBuffer();
  manifest[id] = { width, height, widths, blur: `data:image/webp;base64,${blur.toString("base64")}` };
  console.log(`✓ ${id} (${width}×${height}) → ${widths.join(", ")}`);
}

fs.writeFileSync(JSON_OUT, JSON.stringify(manifest, null, 2) + "\n");

// Share image (Open Graph), 1200 × 630, with the dining room photo (El Muro's own).
const og = path.resolve("public/og.jpg");
if (old(og, path.join(SRC, "salon.jpg"))) {
  const layer = Buffer.from(`<svg xmlns="http://www.w3.org/2000/svg" width="1200" height="630">
  <defs><linearGradient id="g" x1="0" y1="0" x2="0" y2="1"><stop offset="0.3" stop-color="#0A1813" stop-opacity="0"/><stop offset="1" stop-color="#0A1813" stop-opacity="0.9"/></linearGradient></defs>
  <rect width="1200" height="630" fill="url(#g)"/>
  <g transform="translate(64 470) scale(0.9)"><path d="M14 116 C14 56 34 18 74 8" fill="none" stroke="#A7A57E" stroke-width="22" stroke-linecap="round"/><path d="M30 116 C30 66 46 34 78 22" fill="none" stroke="#3A7C97" stroke-width="9" stroke-linecap="round"/></g>
  <text x="170" y="560" font-family="Georgia, serif" font-size="80" fill="#EFE8DA">el Muro</text>
  <text x="172" y="596" font-family="Arial, sans-serif" font-size="18" letter-spacing="5" fill="#E3A465">FONDA GOURMET · EL CHALTÉN</text>
</svg>`);
  await sharp(path.join(SRC, "salon.jpg")).resize(1200, 630, { fit: "cover" }).composite([{ input: layer }]).jpeg({ quality: 82 }).toFile(og);
  console.log("✓ og.jpg");
}
