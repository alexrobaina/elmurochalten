import { translator } from "@/content/dictionaries";
import { hasReferencePhotos, isImageKey } from "@/content/images";
import type { SiteData } from "@/lib/site-data";
import { HOME_PATH, menuPath, type Locale } from "@/lib/i18n";
import { structuredData } from "@/lib/structuredData";
import { Footer } from "./Footer";
import { LanguageSwitcher } from "./LanguageSwitcher";
import { Arch } from "./Logo";
import { Menu } from "./Menu";
import { Motion } from "./Motion";

/**
 * The menu page (/carta, /en/carta…; 12/12/2026): the whole menu, out of the home page. The printed QR leads to the
 * Spanish one, so the languages come first, by their own names: a visitor finds theirs without reading Spanish.
 */
export function MenuPage({ locale, data }: { locale: Locale; data: SiteData }) {
  const t = translator(locale, data.texts);
  const home = HOME_PATH[locale];
  const photos = (data.menu ?? []).flatMap((s) => s.dishes.map((p) => p.photo)).filter(isImageKey);
  const jsonLd = JSON.stringify(structuredData(locale, data)).replace(/</g, "\\u003c");
  return (
    <div className="menu-page">
      <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: jsonLd }} />
      <a className="skip" href="#top">
        {t("skip")}
      </a>
      <div className="grain" aria-hidden="true" />
      <header className="menu-bar">
        <div className="wrap menu-bar-in">
          <a className="brand" href={home} aria-label={t("brand.aria")}>
            <Arch />
            <b>el Muro</b>
          </a>
          <a className="btn btn-ink" href={`${home}#reservar`}>
            {t("cta.mesa")}
          </a>
        </div>
      </header>
      <main id="top" tabIndex={-1}>
        <Menu
          locale={locale}
          t={t}
          sections={data.menu}
          languages={data.locales}
          languageChoice={<LanguageSwitcher locale={locale} label={t("lang.aria")} locales={data.locales} variant="names" href={menuPath} />}
        />
      </main>
      <Footer locale={locale} t={t} config={data.config} locales={data.locales} withReferencePhotos={hasReferencePhotos(photos)} />
      {/* The home's motion: smooth scroll, the dish preview on hover ("Pasá el mouse por un plato"). */}
      <Motion viewLabel={t("cur.ver")} />
    </div>
  );
}
