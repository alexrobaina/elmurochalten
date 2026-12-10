import type { TextKey, T } from "@/content/dictionaries";
import type { ImageKey } from "@/content/images";
import { seasons } from "@/content/site";
import { emphasis } from "@/lib/emphasis";
import { INTL_LOCALE, languageList, type Locale } from "@/lib/i18n";
import { Carousel } from "./Carousel";
import { Photo, PhotoMark } from "./Photo";

// The place: postcards of the house in a carousel. The first is the real photo of the dining room; the rest are
// "Foto pendiente" frames with the brief for the photo shoot, until El Muro takes them.
// To add a photo: put it in fotos/ and in images.ts, run `npm run images` and set its key in `photo`.
const POSTCARDS: { n: 1 | 2 | 3 | 4 | 5; shape: "h" | "v"; photo?: ImageKey; tone?: "peach" | "pink" | "paper" }[] = [
  { n: 1, shape: "h", photo: "salon" },
  { n: 2, shape: "v", tone: "peach" },
  { n: 3, shape: "v", tone: "paper" },
  { n: 4, shape: "h", tone: "pink" },
  { n: 5, shape: "v", tone: "peach" },
];

/** The text under the count of languages, agreeing with it ("1 idioma", "3 idiomas"; Russian 1 / 2–4 / 5+). */
export function factKey(n: number, locale: Locale): TextKey {
  const category = new Intl.PluralRules(INTL_LOCALE[locale]).select(n);
  return category === "one" || category === "few" || category === "many" ? `fa.2.${category}` : "fa.2";
}

/** `languages`: the site's enabled languages (AD-9): the count and names in the facts. */
export function Place({ locale, t, languages }: { locale: Locale; t: T; languages: readonly Locale[] }) {
  return (
    <section className="place" id="lugar" aria-labelledby="place-title">
      <header className="wrap place-head">
        <span className="kicker">{t("p.k")}</span>
        <h2 id="place-title">{emphasis(t("p.t"))}</h2>
      </header>
      <Carousel label={t("p.reg")} previous={t("p.ant")} next={t("p.sig")}>
        {POSTCARDS.map((p) => (
          <figure className={`postal postal-${p.shape}`} key={p.n}>
            {p.photo ? (
              <div className="postal-photo">
                <Photo photoKey={p.photo} locale={locale} sizes="(max-width: 900px) 92vw, 60vw" />
                <PhotoMark photoKey={p.photo} locale={locale} />
              </div>
            ) : (
              <div className={`postal-photo postal-pending tone-${p.tone}`}>
                <span className="pending-k">{t("p.pend")}</span>
                <span className="pending-d">{t(`p.d${p.n}` as TextKey)}</span>
              </div>
            )}
            <figcaption>{t(`p.c${p.n}` as TextKey)}</figcaption>
          </figure>
        ))}
      </Carousel>
      <div className="wrap facts">
        <div className="fact">
          <b className="countup" data-to={seasons}>
            {seasons}
          </b>
          <p>{t("fa.1")}</p>
        </div>
        <div className="fact">
          <b>{languages.length}</b>
          <p>{t(factKey(languages.length, locale), { idiomas: languageList(languages, locale) })}</p>
        </div>
        <div className="fact">
          <b>12:00</b>
          <p>{t("fa.3")}</p>
        </div>
      </div>
    </section>
  );
}
