import type { T } from "@/content/dictionaries";
import type { ImageKey } from "@/content/images";
import type { SiteData } from "@/lib/site-data";
import { formatPrice } from "@/lib/money";
import type { Locale } from "@/lib/i18n";
import { Photo, PhotoMark } from "./Photo";

/** The signature dish: comes from `plato_destacado` in Config. If there is none, the section isn't shown. */
export function SignatureDish({ locale, t, dish }: { locale: Locale; t: T; dish: SiteData["featured"] }) {
  if (!dish) return null;
  const photo = dish.photo as ImageKey | undefined;
  const [first, ...rest] = dish.name.split(" ");
  return (
    <section className="feature" id="feature" aria-label={t("f.aria")}>
      {photo && <Photo photoKey={photo} locale={locale} sizes="100vw" className="feature-img" id="featureImg" alt={dish.name} />}
      <div className="feature-shade" />
      {photo && <PhotoMark photoKey={photo} locale={locale} />}
      <div className="feature-in">
        <div className="wrap">
          <span className="kicker">{t("f.k")}</span>
          <h2 id="featureTitle">
            {first} {rest.length > 0 && <em>{rest.join(" ")}</em>}
          </h2>
          <div className="feature-meta">
            <span className="fp">{formatPrice(dish.price)}</span>
            {dish.description && <p>{dish.description}</p>}
          </div>
        </div>
      </div>
    </section>
  );
}
