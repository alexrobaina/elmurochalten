import type { T } from "@/content/dictionaries";
import type { ClaveImagen } from "@/content/images";
import type { DatosSitio } from "@/lib/site-data";
import { formatearPrecio } from "@/lib/money";
import type { Idioma } from "@/lib/i18n";
import { Foto, MarcaFoto } from "./Photo";

/** El plato de la casa: sale de `plato_destacado` en Config. Si no hay, la sección no se muestra. */
export function PlatoDeLaCasa({ idioma, t, plato }: { idioma: Idioma; t: T; plato: DatosSitio["destacado"] }) {
  if (!plato) return null;
  const foto = plato.foto as ClaveImagen | undefined;
  const [primera, ...resto] = plato.nombre.split(" ");
  return (
    <section className="feature" id="feature" aria-label={t("f.aria")}>
      {foto && <Foto clave={foto} idioma={idioma} sizes="100vw" className="feature-img" id="featureImg" alt={plato.nombre} />}
      <div className="feature-shade" />
      {foto && <MarcaFoto clave={foto} idioma={idioma} />}
      <div className="feature-in">
        <div className="wrap">
          <span className="kicker">{t("f.k")}</span>
          <h2 id="featureTitle">
            {primera} {resto.length > 0 && <em>{resto.join(" ")}</em>}
          </h2>
          <div className="feature-meta">
            <span className="fp">{formatearPrecio(plato.precio)}</span>
            {plato.descripcion && <p>{plato.descripcion}</p>}
          </div>
        </div>
      </div>
    </section>
  );
}
