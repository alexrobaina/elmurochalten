import type { T } from "@/content/dictionaries";
import { hasReferencePhotos } from "@/content/images";
import { seasons } from "@/content/site";
import type { Locale } from "@/lib/i18n";
import { Photo } from "./Photo";
import { Arch } from "./Logo";

// "La casa": El Muro's story told as a letter from the house, not as one giant paragraph.
// On the left, the photo of the grill in the yard (landscape, uncropped) with the logo's arch behind it
// (sage and petrol blue, its colours); on the right, the quote as a headline, the standfirst and the signature.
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
