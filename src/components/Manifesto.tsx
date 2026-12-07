import type { T } from "@/content/dictionaries";
import { hasReferencePhotos } from "@/content/images";
import { seasons } from "@/content/site";
import type { Locale } from "@/lib/i18n";
import { Photo } from "./Photo";
import { Arch } from "./Logo";

// "La casa": la historia de El Muro contada como una carta de la casa, no como un párrafo gigante.
// A la izquierda, la foto del asador en el patio (horizontal, entera) con el arco del logo detrás
// (salvia y azul petróleo, sus colores); a la derecha, la frase como titular, la bajada y la firma.
export function Manifesto({ locale, t }: { locale: Locale; t: T }) {
  return (
    <section className="manifesto" id="story" aria-labelledby="house-title">
      <div className="wrap house">
        <figure className="house-photo">
          <Arch className="house-arch" />
          <div className="house-frame">
            <Photo photoKey="asador-patio" locale={locale} sizes="(min-width: 901px) 44vw, 92vw" />
          </div>
          <figcaption>{t("m.cap")}</figcaption>
        </figure>
        <div className="house-text">
          <span className="kicker">{t("m.k")}</span>
          <h2 id="house-title" className="house-title">
            {t("m.title", { n: seasons })}
          </h2>
          <p className="house-subtitle">{t("m.body")}</p>
          <div className="msign">
            <span className="hand">{t("m.sign")}</span>
            <span>{t("m.note")}</span>
            {hasReferencePhotos(["asador-patio"]) && <span>{t("refs")}</span>}
          </div>
        </div>
      </div>
    </section>
  );
}
