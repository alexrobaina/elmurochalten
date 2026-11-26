import type { T } from "@/content/dictionaries";
import { temporadas } from "@/content/site";
import { enfasis } from "@/lib/enfasis";
import type { Idioma } from "@/lib/i18n";
import { Foto } from "./Foto";

export function ElLugar({ idioma, t }: { idioma: Idioma; t: T }) {
  return (
    <section className="place" id="lugar">
      <div className="place-pin" id="placePin">
        <div className="arch" id="arch">
          <Foto clave="salon" idioma={idioma} sizes="100vw" />
        </div>
        <div className="place-words" aria-hidden="true">
          <span>{t("p.w1")}</span>
          <span>{t("p.w2")}</span>
          <span>{t("p.w3")}</span>
        </div>
        <div className="place-title">
          <span className="kicker">{t("p.k")}</span>
          <h2>{enfasis(t("p.t"))}</h2>
        </div>
      </div>
      <div className="facts">
        <div className="fact">
          <b className="countup" data-to={temporadas}>
            {temporadas}
          </b>
          <p>{t("fa.1")}</p>
        </div>
        <div className="fact">
          <b>3</b>
          <p>{t("fa.2")}</p>
        </div>
        <div className="fact">
          <b>7:00</b>
          <p>{t("fa.3")}</p>
        </div>
      </div>
    </section>
  );
}
