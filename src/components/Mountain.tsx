import type { T } from "@/content/dictionaries";
import { site } from "@/content/site";
import { emphasis } from "@/lib/emphasis";
import type { Locale } from "@/lib/i18n";
import { Photo } from "./Photo";

// Dónde estamos: El Muro sobre la San Martín, a pasos de los senderos. A la izquierda el texto y cómo llegar;
// a la derecha la foto del Torre (Lenga Studio) en su tamaño, entonada al rosa del atardecer, con un cartel
// de sendero de madera como los del pueblo. Los nombres de las lagunas son nombres propios: no se traducen.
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
