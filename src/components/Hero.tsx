import { site, temporadas } from "@/content/site";
import type { T } from "@/content/dictionaries";
import type { Idioma } from "@/lib/i18n";
import { Foto } from "./Photo";

export function Portada({ idioma, t }: { idioma: Idioma; t: T }) {
  return (
    <section className="hero" id="hero" aria-label={t("h.aria")}>
      <div className="hero-frame" id="heroFrame">
        <div className="hero-move" id="heroMove">
          <Foto clave="fachada" idioma={idioma} sizes="100vw" className="hero-img" id="heroImg" prioridad />
        </div>
        <div className="hero-shade" />
      </div>
      <div className="hero-badge" aria-hidden="true">
        <svg viewBox="0 0 120 120">
          <defs>
            <path id="circ" d="M60,60 m-46,0 a46,46 0 1,1 92,0 a46,46 0 1,1 -92,0" />
          </defs>
          <text fontFamily="var(--font-body), Arial, sans-serif" fontSize="10.5" fontWeight="700" letterSpacing="3.2" fill="#EFE8DA">
            <textPath href="#circ">{t("badge")}</textPath>
          </text>
        </svg>
        <b>{temporadas}</b>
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
              {site.direccion.calle}
            </div>
            <div className="hide-s">
              <small>{t("h.k2")}</small>
              {t("h.v2", { n: temporadas })}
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
