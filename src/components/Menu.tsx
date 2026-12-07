import type { T } from "@/content/dictionaries";
import { isImageKey, hasReferencePhotos, image, defaultImageUrl, type ImageKey } from "@/content/images";
import type { MenuSectionView } from "@/features/menu/types";
import { formatPrice } from "@/lib/money";
import { emphasis } from "@/lib/emphasis";
import type { Locale } from "@/lib/i18n";
import { Photo } from "./Photo";
import { ActiveMenuIndex } from "./ActiveMenuIndex";

const twoDigits = (n: number) => String(n).padStart(2, "0");

export function Menu({ locale, t, sections }: { locale: Locale; t: T; sections: MenuSectionView[] | null }) {
  // Las miniaturas no llevan la marca una por una (AD-11): se avisa en la nota de la carta.
  const withReferencePhotos = hasReferencePhotos((sections ?? []).flatMap((s) => s.dishes.map((p) => p.photo)).filter(isImageKey));
  return (
    <section className="carta on-paper" id="carta">
      <div className="wrap">
        <div className="carta-top">
          <h2>{emphasis(t("c.t"))}</h2>
          <p>
            {t("c.p")} <span className="solo-hover">{t("c.hover")}</span>
          </p>
        </div>
        {sections === null ? (
          <p className="carta-aviso" role="status">
            {t("c.aviso")}
          </p>
        ) : (
          <div className="carta-grid">
            <nav className="cindex" id="cindex" aria-label={t("c.indice")}>
              {sections.map((s, n) => (
                <a key={s.id} href={`#cat-${s.id}`} data-n={n} className={n === 0 ? "active" : undefined}>
                  <small>{twoDigits(n + 1)}</small>
                  {s.name}
                </a>
              ))}
            </nav>
            <div id="cgroups">
              {sections.map((s, n) => (
                <div className="cgroup" id={`cat-${s.id}`} data-n={n} key={s.id}>
                  <h3>
                    <small>{twoDigits(n + 1)}</small>
                    {s.name}
                  </h3>
                  {s.dishes.map((p) => {
                    const photo = p.photo as ImageKey | undefined;
                    return (
                      <div
                        className={`dish${photo ? " has-photo" : ""}`}
                        key={p.id}
                        data-img={photo ? defaultImageUrl(photo) : undefined}
                        data-origin={photo ? image(photo).origin : undefined}
                      >
                        <span className="thumb">{photo && <Photo photoKey={photo} locale={locale} sizes="84px" alt="" />}</span>
                        <span className="dn">
                          {p.name}
                          {p.veggie && <span className="tag">{t("c.veggie")}</span>}
                        </span>
                        <span className="dp">{formatPrice(p.price)}</span>
                        {p.subtitle && <span className="ds">{p.subtitle}</span>}
                      </div>
                    );
                  })}
                </div>
              ))}
            </div>
            <ActiveMenuIndex />
          </div>
        )}
        <p className="carta-note">
          {t("c.note")}
          {withReferencePhotos && ` · ${t("refs")}`}
        </p>
      </div>
      <div className="peek" id="peek" aria-hidden="true">
        {/* eslint-disable-next-line @next/next/no-img-element -- la vista previa la completa Movimiento */}
        <img id="peekImg" alt="" />
        <span className="ref" id="peekRef" hidden>
          {t("ref")}
        </span>
      </div>
    </section>
  );
}
