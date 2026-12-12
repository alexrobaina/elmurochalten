import type { T } from "@/content/dictionaries";
import type { MenuSectionView } from "@/features/menu/types";
import { emphasis } from "@/lib/emphasis";
import { languageList, menuPath, type Locale } from "@/lib/i18n";

const twoDigits = (n: number) => String(n).padStart(2, "0");

/**
 * The menu on the home page (12/12/2026): a short invitation instead of the whole menu, which was very long. The
 * sections are links straight into the menu page; "Ver la carta" opens it at the top.
 */
export function MenuTeaser({ locale, t, sections, languages }: { locale: Locale; t: T; sections: MenuSectionView[] | null; languages: readonly Locale[] }) {
  const page = menuPath(locale);
  return (
    <section className="menu menu-teaser on-paper" id="carta" aria-labelledby="menu-teaser-title">
      <div className="wrap">
        <div className="menu-top">
          <h2 id="menu-teaser-title">{emphasis(t("c.t"))}</h2>
          <div className="menu-intro">
            <p>{t("c.lead")}</p>
            <p>{t("c.p", { idiomas: languageList(languages, locale) })}</p>
            <a className="btn btn-ink" href={page}>
              {t("c.ver")}
            </a>
          </div>
        </div>
        {sections?.length ? (
          <nav className="teaser-index" aria-label={t("c.indice")}>
            {sections.map((s, n) => (
              <a key={s.id} href={`${page}#cat-${s.id}`}>
                <small>{twoDigits(n + 1)}</small>
                {s.name}
              </a>
            ))}
          </nav>
        ) : null}
      </div>
    </section>
  );
}
