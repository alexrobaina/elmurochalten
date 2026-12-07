import type { T } from "@/content/dictionaries";
import { site } from "@/content/site";
import { emphasis } from "@/lib/emphasis";
import type { Locale } from "@/lib/i18n";
import { Photo } from "./Photo";

// Where we are: El Muro on San Martín, steps from the trails. On the left the text and directions;
// on the right the photo of the Torre (Lenga Studio) at its own size, toned to the sunset pink, with a wooden
// trail sign like the ones in town. The lagoon names are proper nouns: they are not translated.
const TRAILS = ["Laguna Torre", "Laguna de los Tres"];

export function Mountain({ locale, t }: { locale: Locale; t: T }) {
  const { lat, lng } = site.coordinates;
  const map = `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(`${site.name}, ${site.address.street}, ${site.address.locality}`)}&center=${lat},${lng}`;
  return (
    <section className="mountain" id="mountain" aria-labelledby="where-title">
      <div className="wrap where">
        <div className="where-text">
          <span className="kicker">{t("mo.k")}</span>
          <h2 id="where-title">{emphasis(t("mo.t"))}</h2>
          <p>{t("mo.p")}</p>
          <p className="where-dir">
            {site.address.street}, {site.address.locality}
            <a href={map} target="_blank" rel="noopener">
              {t("ft.mapa")}
            </a>
          </p>
        </div>
        <figure className="where-photo">
          <div className="where-frame">
            <Photo photoKey="torre-bn" locale={locale} sizes="(min-width: 901px) 46vw, 92vw" id="mountainImg" />
          </div>
          <div className="sign" aria-hidden="true">
            <i className="sign-post" />
            {TRAILS.map((s, k) => (
              <span className={`plank plank-${k + 1}`} key={s}>
                {s}
              </span>
            ))}
          </div>
          <figcaption>{t("mo.foto")}</figcaption>
        </figure>
      </div>
    </section>
  );
}
