import { HOME_PATH, LANG_TAG, NATIVE_NAME, type Locale } from "@/lib/i18n";

type Props = {
  locale: Locale;
  label: string;
  /** The site's enabled languages (Config `idiomas`, AD-9), Spanish first. */
  locales: readonly Locale[];
  /**
   * `menu`: the top bar, where room is short. With more than three languages it becomes a drop-down with each language's
   * own name (a <details>, so it opens without JS). `list` (default): the full-screen menu, the footer, the 404.
   * `names`: always the languages' own names (the menu page, where a visitor from the QR picks theirs).
   */
  variant?: "menu" | "list" | "names";
  /** Where each language leads: its home (default) or the same page in that language (the menu page). */
  href?: (l: Locale) => string;
};

/** A language's link, in its own language (each locale is its own page, AD-9). */
const link = (l: Locale, current: Locale, text: string, href: (l: Locale) => string) => (
  <a key={l} href={href(l)} hrefLang={LANG_TAG[l]} lang={LANG_TAG[l]} aria-current={l === current ? "page" : undefined}>
    {text}
  </a>
);

/**
 * Language switcher. Up to three languages: the codes in a pill (ES EN FR), as always. More: the top bar shows a
 * drop-down and the other places wrap the languages' own names (Deutsch, 中文, עברית), so nothing overflows at 360 px.
 */
const home = (l: Locale) => HOME_PATH[l];

export function LanguageSwitcher({ locale, label, locales, variant = "list", href = home }: Props) {
  if (locales.length <= 1) return null;
  if (locales.length <= 3 && variant !== "names") {
    return (
      <nav className="lang" aria-label={label}>
        {locales.map((l) => link(l, locale, l.toUpperCase(), href))}
      </nav>
    );
  }
  if (variant === "menu") {
    return (
      <details className="lang lang-menu">
        <summary aria-label={`${label}: ${NATIVE_NAME[locale]}`}>
          <span aria-hidden="true">{locale.toUpperCase()}</span>
          <svg aria-hidden="true" viewBox="0 0 10 6" width="10" height="6">
            <path d="M1 1l4 4 4-4" fill="none" stroke="currentColor" strokeWidth="1.5" />
          </svg>
        </summary>
        <nav aria-label={label}>{locales.map((l) => link(l, locale, NATIVE_NAME[l], href))}</nav>
      </details>
    );
  }
  return (
    <nav className="lang lang-names" aria-label={label}>
      {locales.map((l) => link(l, locale, NATIVE_NAME[l], href))}
    </nav>
  );
}
