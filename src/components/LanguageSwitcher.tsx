import { LOCALES, HOME_PATH, type Locale } from "@/lib/i18n";

/** Selector de idioma: links a `/`, `/en` y `/fr` (cada idioma es su propia página, AD-9). */
export function LanguageSwitcher({ locale, label }: { locale: Locale; label: string }) {
  return (
    <nav className="lang" aria-label={label}>
      {LOCALES.map((i) => (
        <a key={i} href={HOME_PATH[i]} hrefLang={i} lang={i} aria-current={i === locale ? "page" : undefined}>
          {i.toUpperCase()}
        </a>
      ))}
    </nav>
  );
}
