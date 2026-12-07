// Draft guard logic (AD-11), kept separate so it can be tested.

/** Visible text of an HTML document: no <script>, <style>, comments or tags. */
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

/** Photos with "reference" origin used in the HTML (attributes set by <Photo>). */
export function referencePhotos(html) {
  const photos = new Set();
  for (const m of html.matchAll(/<picture\b[^>]*>/g)) {
    const tag = m[0];
    if (/data-origin="reference"/.test(tag)) photos.add(/data-photo="([^"]+)"/.exec(tag)?.[1] ?? "?");
  }
  return [...photos].sort();
}

/**
 * Photos with "reference" origin in the manifest (src/content/images.ts). Even if no page uses them today,
 * the spreadsheet menu can pick them after the build (Carta.foto), so they also block production.
 */
export function manifestReferencePhotos(source) {
  const photos = [];
  for (const m of source.matchAll(/^ {2}"?([\w-]+)"?: \{\s*\n\s*origin: "(el-muro|lenga|reference)"/gm)) if (m[2] === "reference") photos.push(m[1]);
  return photos.sort();
}

/** Draft texts: [in brackets], "Demo", "boceto". */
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

/** The guard blocks on Vercel deploys (production and preview) or when asked to; ALLOW_DRAFT=1 lets it pass. */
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
