import type { T } from "@/content/dictionaries";
import { hayReferencias, type ClaveImagen } from "@/content/images";
import { temporadas } from "@/content/site";
import type { Idioma } from "@/lib/i18n";
import { Foto } from "./Foto";

const PASTILLAS: Record<string, ClaveImagen> = { goulash: "goulash", fuego: "fuego-nieve", torre: "torre-atardecer" };

export function Manifiesto({ idioma, t }: { idioma: Idioma; t: T }) {
  // {n} son las temporadas; {goulash}, {fuego} y {torre} quedan como marcas de las fotos.
  const partes = t("m.text", { n: temporadas }).split(/(\{[a-z]+\})/);
  return (
    <section className="manifesto" id="historia">
      <div className="wrap">
        <span className="kicker">{t("m.k")}</span>
        <p className="mtext" id="mtext">
          {partes.map((parte, i) => {
            const m = parte.match(/^\{([a-z]+)\}$/);
            if (m && PASTILLAS[m[1]])
              return (
                <span className="pill" key={i}>
                  <Foto clave={PASTILLAS[m[1]]} idioma={idioma} sizes="120px" alt="" />
                </span>
              );
            return parte.split(/(\s+)/).map((w, j) => (/^\s*$/.test(w) ? w : <span className="mw" key={`${i}-${j}`}>{w}</span>));
          })}
        </p>
        <div className="msign">
          <span className="hand">{t("m.sign")}</span>
          <span>{t("m.note")}</span>
          {/* Las fotos de las pastillas son chicas para llevar la marca (AD-11): se avisa acá. */}
          {hayReferencias(Object.values(PASTILLAS)) && <span>{t("refs")}</span>}
        </div>
      </div>
    </section>
  );
}
