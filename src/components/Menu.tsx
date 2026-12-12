import type { T } from "@/content/dictionaries";
import { isImageKey, hasReferencePhotos } from "@/content/images";
import type { MenuSectionView } from "@/features/menu/types";
import { formatPrice } from "@/lib/money";
import { emphasis } from "@/lib/emphasis";
import { languageList, type Locale } from "@/lib/i18n";
import { DishPhoto, dishPhotoOrigin, dishPreviewUrl } from "./Photo";
import { ActiveMenuIndex } from "./ActiveMenuIndex";

const twoDigits = (n: number) => String(n).padStart(2, "0");

type Props = {
  locale: Locale;
  t: T;
  sections: MenuSectionView[] | null;
  /** The site's enabled languages (AD-9), named in the intro ("Nuestra carta, en español, inglés y francés."). */
  languages: readonly Locale[];
  /** The menu page's language choice, under the intro. */
  languageChoice?: React.ReactNode;
};

/** The full menu, on its own page (/carta, 12/12/2026): the home only has MenuTeaser. */
export function Menu({ locale, t, sections, languages, languageChoice }: Props) {
  // Thumbnails don't carry the mark one by one (AD-11): it's stated in the menu note.
  const withReferencePhotos = hasReferencePhotos((sections ?? []).flatMap((s) => s.dishes.map((p) => p.photo)).filter(isImageKey));
  return (
    <section className="menu on-paper" id="carta">
      <div className="wrap">
        <div className="menu-top">
          <h1>{emphasis(t("c.t"))}</h1>
          <div className="menu-intro">
            <p>
              {t("c.p", { idiomas: languageList(languages, locale) })} <span className="hover-only">{t("c.hover")}</span>
            </p>
            {languageChoice}
          </div>
        </div>
        {sections === null ? (
          <p className="menu-notice" role="status">
            {t("c.aviso")}
          </p>
        ) : (
          <div className="menu-grid">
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
                    const photo = p.photo;
                    return (
                      <div
                        className={`dish${photo ? " has-photo" : ""}`}
                        key={p.id}
                        data-img={photo ? dishPreviewUrl(photo) : undefined}
                        data-origin={photo ? dishPhotoOrigin(photo) : undefined}
                      >
                        <span className="thumb">{photo && <DishPhoto photo={photo} locale={locale} sizes="84px" alt="" />}</span>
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
        <p className="menu-note">
          {t("c.note")}
          {withReferencePhotos && ` · ${t("refs")}`}
        </p>
      </div>
      <div className="peek" id="peek" aria-hidden="true">
        {/* eslint-disable-next-line @next/next/no-img-element -- the preview is filled in by Motion */}
        <img id="peekImg" alt="" />
        <span className="ref" id="peekRef" hidden>
          {t("ref")}
        </span>
      </div>
    </section>
  );
}
