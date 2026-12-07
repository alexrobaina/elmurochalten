import type { T } from "@/content/dictionaries";
import { hayReferencias } from "@/content/images";
import { temporadas } from "@/content/site";
import type { Idioma } from "@/lib/i18n";
import { Foto } from "./Photo";
import { Arco } from "./Logo";

// "La casa": la historia de El Muro contada como una carta de la casa, no como un párrafo gigante.
// A la izquierda, la foto del asador en el patio (horizontal, entera) con el arco del logo detrás
// (salvia y azul petróleo, sus colores); a la derecha, la frase como titular, la bajada y la firma.
export function Manifiesto({ idioma, t }: { idioma: Idioma; t: T }) {
  return (
    <section className="manifesto" id="historia" aria-labelledby="casa-titulo">
      <div className="wrap casa">
        <figure className="casa-foto">
          <Arco className="casa-arco" />
          <div className="casa-marco">
            <Foto clave="asador-patio" idioma={idioma} sizes="(min-width: 901px) 44vw, 92vw" />
          </div>
          <figcaption>{t("m.cap")}</figcaption>
        </figure>
        <div className="casa-texto">
          <span className="kicker">{t("m.k")}</span>
          <h2 id="casa-titulo" className="casa-titulo">
            {t("m.title", { n: temporadas })}
          </h2>
          <p className="casa-bajada">{t("m.body")}</p>
          <div className="msign">
            <span className="hand">{t("m.sign")}</span>
            <span>{t("m.note")}</span>
            {hayReferencias(["asador-patio"]) && <span>{t("refs")}</span>}
          </div>
        </div>
      </div>
    </section>
  );
}
