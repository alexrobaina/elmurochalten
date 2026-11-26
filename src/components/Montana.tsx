import type { T } from "@/content/dictionaries";
import { enfasis } from "@/lib/enfasis";
import type { Idioma } from "@/lib/i18n";
import { Foto } from "./Foto";

export function Montana({ idioma, t }: { idioma: Idioma; t: T }) {
  return (
    <section className="mountain" id="mountain" aria-label={t("mo.aria")}>
      <Foto clave="torre-bn" idioma={idioma} sizes="100vw" className="mountain-img" id="mountainImg" />
      <div className="mountain-shade" />
      <div className="big-marquee" id="bigMarquee" aria-hidden="true">
        {enfasis(t("mo.marquee"))} {enfasis(t("mo.marquee"))}
      </div>
      <div className="mountain-cap">
        <p>{t("mo.p")}</p>
        <small>{t("mo.foto")}</small>
      </div>
    </section>
  );
}
