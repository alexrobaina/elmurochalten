import { LOCALES, HOME_PATH, type Locale } from "@/lib/i18n";

/** Language switcher: links to `/`, `/en` and `/fr` (each locale is its own page, AD-9). */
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
