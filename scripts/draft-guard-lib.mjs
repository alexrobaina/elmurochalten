// Draft guard logic (AD-11), kept separate so it can be tested.
import fs from "node:fs";
import path from "node:path";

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

/**
 * Draft texts in the dictionaries' entries (`"key": "text"` in src/content/dictionaries.ts and
 * src/content/translations/*.ts). A language the owner has switched off isn't prerendered with content (its home is a
 * 404), but she can switch it on after the deploy (AD-9): its texts are checked here, in the source. `skipKeys`: the keys
 * editable from the panel's Textos (src/content/editable-texts.ts), which the owner may have overridden; the rendered
 * pages catch those.
 */
export function dictionaryDrafts(source, skipKeys = new Set()) {
  const findings = new Set();
  for (const m of source.matchAll(/"([^"\\\n]+)":\s*"((?:[^"\\\n]|\\.)*)"/g)) {
    if (skipKeys.has(m[1])) continue;
    for (const t of draftTexts(m[2])) findings.add(t);
  }
  return [...findings];
}

/** The keys editable from the panel's Textos screen, from src/content/editable-texts.ts (`{ key: "h.lede", … }`). */
export function editableKeys(source) {
  return new Set([...source.matchAll(/\bkey: "([^"]+)"/g)].map((m) => m[1]));
}

/** Is the prerendered page a 404 (a switched-off language's home)? From its .meta next to the HTML. */
export function isNotFoundPage(htmlPath) {
  try {
    return JSON.parse(fs.readFileSync(htmlPath.replace(/\.html$/, ".meta"), "utf8")).status === 404;
  } catch {
    return false;
  }
}

/** The guard blocks on Vercel deploys (production and preview) or when asked to; ALLOW_DRAFT=1 lets it pass. */
export function guardMode(env) {
  const strict = env.VERCEL_ENV === "production" || env.VERCEL_ENV === "preview" || env.GUARDA_BORRADORES === "estricta";
  return { strict, allowed: env.ALLOW_DRAFT === "1" };
}

/**
 * Finds a generated page's HTML. `next build` writes it to .next/server/app/<file>, but other build setups
 * (Vercel's Next.js builder) may place it elsewhere under .next, or not write it at all. Returns null if absent.
 */
export function findPageFile(nextDir, file) {
  const direct = path.join(nextDir, "server", "app", file);
  if (fs.existsSync(direct)) return direct;
  const stack = [nextDir];
  while (stack.length) {
    const dir = stack.pop();
    let entries;
    try {
      entries = fs.readdirSync(dir, { withFileTypes: true });
    } catch {
      continue;
    }
    for (const e of entries) {
      const full = path.join(dir, e.name);
      if (e.isDirectory()) {
        if (e.name !== "cache" && e.name !== "dev" && e.name !== "node_modules") stack.push(full);
      } else if (e.name === file && full.includes(`${path.sep}app${path.sep}`)) {
        return full;
      }
    }
  }
  return null;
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
