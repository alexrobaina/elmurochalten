import { site, seasons } from "@/content/site";
import type { T } from "@/content/dictionaries";
import type { Locale } from "@/lib/i18n";
import { Photo } from "./Photo";

export function Hero({ locale, t }: { locale: Locale; t: T }) {
  return (
    <section className="hero" id="hero" aria-label={t("h.aria")}>
      <div className="hero-frame" id="heroFrame">
        <div className="hero-move" id="heroMove">
          <Photo photoKey="fachada" locale={locale} sizes="100vw" className="hero-img" id="heroImg" priority />
        </div>
        <div className="hero-shade" />
      </div>
      <div className="hero-badge" aria-hidden="true">
        <svg viewBox="0 0 120 120">
          <defs>
            <path id="circ" d="M60,60 m-46,0 a46,46 0 1,1 92,0 a46,46 0 1,1 -92,0" />
          </defs>
          {/* The ring always runs from the path's start: a right-to-left page (Hebrew) would push it off the path. Each word
              still reads in its own direction. --f-body: the locale's font (Hebrew, Chinese). */}
          <text direction="ltr" fontFamily="var(--f-body)" fontSize="10.5" fontWeight="700" letterSpacing={locale === "he" || locale === "zh" ? "1.2" : "3.2"} fill="#EFE8DA">
            <textPath href="#circ">{t("badge")}</textPath>
          </text>
        </svg>
        <b>{seasons}</b>
      </div>
      <div className="hero-content">
        <div className="wrap">
          <h1 id="heroTitle">
            <span className="line">
              <span className="line-in">{t("h.l1")}</span>
            </span>{" "}
            <span className="line">
              <span className="line-in">
                <em>{t("h.l2")}</em>
              </span>
            </span>
          </h1>
          <div className="hero-row" id="heroRow">
            <p>{t("h.lede")}</p>
            <div className="hide-xs">
              <small>{t("h.k1")}</small>
              {site.address.street}
            </div>
            <div className="hide-s">
              <small>{t("h.k2")}</small>
              {t("h.v2", { n: seasons })}
            </div>
            <a className="btn btn-amber" href="#reservar" data-cursor="↓">
              <span>{t("cta.mesa")}</span> <span className="arr" aria-hidden="true">→</span>
            </a>
          </div>
        </div>
      </div>
    </section>
  );
}
