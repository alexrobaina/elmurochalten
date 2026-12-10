import { translator } from "@/content/dictionaries";
import { emphasis } from "@/lib/emphasis";
import { DIR, HOME_PATH, LANG_TAG, type Locale } from "@/lib/i18n";
import { loadEnabledLocales } from "@/lib/locales";
import { LanguageSwitcher } from "./LanguageSwitcher";
import { Arch } from "./Logo";

/**
 * Not-found page in `locale`. `root`: the locale of the page's <html>, when it differs (a switched-off language's home
 * shows the Spanish page): the content then carries its own lang and direction.
 */
export async function NotFoundView({ locale, root = locale }: { locale: Locale; root?: Locale }) {
  const t = translator(locale);
  const locales = await loadEnabledLocales();
  const own = root === locale ? {} : { lang: LANG_TAG[locale], dir: DIR[locale] };
  return (
    <main className="wrap notfound" {...own}>
      <a className="brand" href={HOME_PATH[locale]} aria-label={t("brand.aria")}>
        <Arch />
        <b>el Muro</b>
      </a>
      <h1>{emphasis(t("nf.title"))}</h1>
      <p>{t("nf.text")}</p>
      <div>
        <a className="btn btn-amber" href={HOME_PATH[locale]}>
          <span>{t("nf.back")}</span> <span className="arr" aria-hidden="true">→</span>
        </a>
      </div>
      <LanguageSwitcher locale={locale} label={t("lang.aria")} locales={locales} />
    </main>
  );
}
