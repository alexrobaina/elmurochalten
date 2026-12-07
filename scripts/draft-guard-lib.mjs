// Lógica de la guarda de borradores (AD-11), separada para poder testearla.

/** Texto visible de un HTML: sin <script>, <style>, comentarios ni etiquetas. */
export function visibleText(html) {
  return html
    .replace(/<script\b[\s\S]*?<\/script>/gi, " ")
    .replace(/<style\b[\s\S]*?<\/style>/gi, " ")
    .replace(/<!--[\s\S]*?-->/g, " ")
    .replace(/<[^>]+>/g, " ")
    .replace(/&amp;/g, "&")
    .replace(/&#x27;|&#39;/g, "'")
    .replace(/&quot;/g, '"')
    .replace(/\s+/g, " ");
}

/** Fotos de origen "reference" usadas en el HTML (atributos que pone <Foto>). */
export function referencePhotos(html) {
  const photos = new Set();
  for (const m of html.matchAll(/<picture\b[^>]*>/g)) {
    const tag = m[0];
    if (/data-origin="reference"/.test(tag)) photos.add(/data-photo="([^"]+)"/.exec(tag)?.[1] ?? "?");
  }
  return [...photos].sort();
}

/**
 * Fotos con origen "reference" en el manifiesto (src/content/images.ts). Aunque hoy ninguna página las use,
 * la carta de la planilla puede elegirlas después del build (Carta.foto), así que también bloquean producción.
 */
export function manifestReferencePhotos(source) {
  const photos = [];
  for (const m of source.matchAll(/^ {2}"?([\w-]+)"?: \{\s*\n\s*origin: "(el-muro|lenga|reference)"/gm)) if (m[2] === "reference") photos.push(m[1]);
  return photos.sort();
}

/** Textos de borrador: [entre corchetes], "Demo", "boceto". */
export function draftTexts(html) {
  const text = visibleText(html);
  const findings = new Set();
  for (const m of text.matchAll(/\[[^\][]{1,120}\]/g)) findings.add(m[0]);
  for (const m of text.matchAll(/\b(d[eé]mo|boceto)\b/gi)) {
    const i = m.index ?? 0;
    findings.add(`…${text.slice(Math.max(0, i - 30), i + 40).trim()}…`);
  }
  return [...findings];
}

/** La guarda bloquea en los deploys de Vercel (producción y preview) o si se pide; ALLOW_DRAFT=1 la deja pasar. */
export function guardMode(env) {
  const strict = env.VERCEL_ENV === "production" || env.VERCEL_ENV === "preview" || env.GUARDA_BORRADORES === "estricta";
  return { strict, allowed: env.ALLOW_DRAFT === "1" };
}

export function checkPages(pages) {
  const photos = new Set();
  const texts = new Set();
  for (const html of Object.values(pages)) {
    referencePhotos(html).forEach((f) => photos.add(f));
    draftTexts(html).forEach((t) => texts.add(t));
  }
  return { photos: [...photos].sort(), texts: [...texts] };
}
