// Lógica de la guarda de borradores (AD-11), separada para poder testearla.

/** Texto visible de un HTML: sin <script>, <style>, comentarios ni etiquetas. */
export function textoVisible(html) {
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

/** Fotos de origen "referencia" usadas en el HTML (atributos que pone <Foto>). */
export function fotosDeReferencia(html) {
  const fotos = new Set();
  for (const m of html.matchAll(/<picture\b[^>]*>/g)) {
    const tag = m[0];
    if (/data-origen="referencia"/.test(tag)) fotos.add(/data-foto="([^"]+)"/.exec(tag)?.[1] ?? "?");
  }
  return [...fotos].sort();
}

/**
 * Fotos con origen "referencia" en el manifiesto (src/content/images.ts). Aunque hoy ninguna página las use,
 * la carta de la planilla puede elegirlas después del build (Carta.foto), así que también bloquean producción.
 */
export function referenciasDelManifiesto(fuente) {
  const fotos = [];
  for (const m of fuente.matchAll(/^ {2}"?([\w-]+)"?: \{\s*\n\s*origen: "(el-muro|lenga|referencia)"/gm)) if (m[2] === "referencia") fotos.push(m[1]);
  return fotos.sort();
}

/** Textos de borrador: [entre corchetes], "Demo", "boceto". */
export function textosDeBorrador(html) {
  const texto = textoVisible(html);
  const hallazgos = new Set();
  for (const m of texto.matchAll(/\[[^\][]{1,120}\]/g)) hallazgos.add(m[0]);
  for (const m of texto.matchAll(/\b(d[eé]mo|boceto)\b/gi)) {
    const i = m.index ?? 0;
    hallazgos.add(`…${texto.slice(Math.max(0, i - 30), i + 40).trim()}…`);
  }
  return [...hallazgos];
}

/** La guarda bloquea en los deploys de Vercel (producción y preview) o si se pide; ALLOW_DRAFT=1 la deja pasar. */
export function modoGuarda(env) {
  const estricta = env.VERCEL_ENV === "production" || env.VERCEL_ENV === "preview" || env.GUARDA_BORRADORES === "estricta";
  return { estricta, permitido: env.ALLOW_DRAFT === "1" };
}

export function revisarPaginas(paginas) {
  const fotos = new Set();
  const textos = new Set();
  for (const html of Object.values(paginas)) {
    fotosDeReferencia(html).forEach((f) => fotos.add(f));
    textosDeBorrador(html).forEach((t) => textos.add(t));
  }
  return { fotos: [...fotos].sort(), textos: [...textos] };
}
