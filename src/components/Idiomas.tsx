import { IDIOMAS, RUTA, type Idioma } from "@/lib/i18n";

/** Selector de idioma: links a `/`, `/en` y `/fr` (cada idioma es su propia página, AD-9). */
export function Idiomas({ idioma, etiqueta }: { idioma: Idioma; etiqueta: string }) {
  return (
    <nav className="lang" aria-label={etiqueta}>
      {IDIOMAS.map((i) => (
        <a key={i} href={RUTA[i]} hrefLang={i} lang={i} aria-current={i === idioma ? "page" : undefined}>
          {i.toUpperCase()}
        </a>
      ))}
    </nav>
  );
}
