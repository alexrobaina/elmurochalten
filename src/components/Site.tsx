import { translator } from "@/content/dictionaries";
import { isImageKey, hasReferencePhotos, type ImageKey } from "@/content/images";
import { seasons } from "@/content/site";
import type { SiteData } from "@/lib/site-data";
import { menuPath, type Locale } from "@/lib/i18n";
import { structuredData } from "@/lib/structuredData";
import { MenuTeaser } from "./MenuTeaser";
import { Place } from "./Place";
import { Header } from "./Header";
import { LanguageSwitcher } from "./LanguageSwitcher";
import { Intro } from "./Intro";
import { Manifesto } from "./Manifesto";
import { Mountain } from "./Mountain";
import { Motion } from "./Motion";
import { Footer } from "./Footer";
import { Hero } from "./Hero";
import { BookingSection } from "./BookingSection";
import { Day } from "./Day";

// The page's fixed photos (menu photos are added from the spreadsheet).
const FIXED: ImageKey[] = ["fachada", "salon", "asador-patio", "locro", "goulash", "cordero-asador", "bife", "torre-bn"];

export function Site({ locale, data }: { locale: Locale; data: SiteData }) {
  // The texts saved from the panel win over the code ones (AD-21); every section gets them through `t`.
  const t = translator(locale, data.texts);
  const menuPhotos = (data.menu ?? []).flatMap((s) => s.dishes.map((p) => p.photo)).filter(isImageKey);
  const withReferencePhotos = hasReferencePhotos([...FIXED, ...menuPhotos]);
  const locales = <LanguageSwitcher locale={locale} label={t("lang.aria")} locales={data.locales} variant="menu" />;
  const localesMenu = <LanguageSwitcher locale={locale} label={t("lang.aria")} locales={data.locales} />;
  const jsonLd = JSON.stringify(structuredData(locale, data)).replace(/</g, "\\u003c");
  return (
    <>
      <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: jsonLd }} />
      <a className="skip" href="#top">
        {t("skip")}
      </a>
      <Intro label={t("load.t")} n={seasons} />
      <div className="grain" aria-hidden="true" />
      <Header
        locale={locale}
        menuHref={menuPath(locale)}
        locales={locales}
        localesMenu={localesMenu}
        t={{
          "brand.aria": t("brand.aria"),
          "nav.aria": t("nav.aria"),
          "nav.dia": t("nav.dia"),
          "nav.carta": t("nav.carta"),
          "nav.lugar": t("nav.lugar"),
          "nav.reservar": t("nav.reservar"),
          "cta.mesa": t("cta.mesa"),
          "lang.aria": t("lang.aria"),
          "menu.abrir": t("menu.abrir"),
          "menu.cerrar": t("menu.cerrar"),
          "ov.dia": t("ov.dia"),
          "ov.res": t("ov.res"),
        }}
      />
      <main id="top" tabIndex={-1}>
        <Hero locale={locale} t={t} />
        <Manifesto locale={locale} t={t} />
        {/* The place before the food (12/12/2026); the whole menu has its own page, the home only invites to it. */}
        <Place locale={locale} t={t} />
        <Day locale={locale} t={t} />
        <MenuTeaser locale={locale} t={t} sections={data.menu} languages={data.locales} />
        {/* The signature dish (SignatureDish) left the page on 27/11/2026: there's no photo of its own and it will be redone. */}
        <Mountain locale={locale} t={t} />
        <BookingSection locale={locale} t={t} data={data} />
      </main>
      <Footer locale={locale} t={t} config={data.config} locales={data.locales} withReferencePhotos={withReferencePhotos} />
      <Motion viewLabel={t("cur.ver")} />
    </>
  );
}
