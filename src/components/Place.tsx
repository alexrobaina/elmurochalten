import type { ClaveTexto, T } from "@/content/dictionaries";
import type { ClaveImagen } from "@/content/images";
import { temporadas } from "@/content/site";
import { enfasis } from "@/lib/emphasis";
import type { Idioma } from "@/lib/i18n";
import { Carrusel } from "./Carousel";
import { Foto, MarcaFoto } from "./Photo";

// El lugar: postales de la casa en un carrusel. La primera es la foto real del salón; las demás son marcos
// "Foto pendiente" con la indicación para la sesión de fotos, hasta que El Muro las haga.
// Para sumar una foto: agregarla en fotos/ y en images.ts, correr `npm run images` y poner su clave en `foto`.
const POSTALES: { n: 1 | 2 | 3 | 4 | 5; forma: "h" | "v"; foto?: ClaveImagen; tono?: "durazno" | "rosa" | "papel" }[] = [
  { n: 1, forma: "h", foto: "salon" },
  { n: 2, forma: "v", tono: "durazno" },
  { n: 3, forma: "v", tono: "papel" },
  { n: 4, forma: "h", tono: "rosa" },
  { n: 5, forma: "v", tono: "durazno" },
];

export function ElLugar({ idioma, t }: { idioma: Idioma; t: T }) {
  return (
    <section className="place" id="lugar" aria-labelledby="lugar-titulo">
      <header className="wrap lugar-head">
        <span className="kicker">{t("p.k")}</span>
        <h2 id="lugar-titulo">{enfasis(t("p.t"))}</h2>
      </header>
      <Carrusel etiqueta={t("p.reg")} anterior={t("p.ant")} siguiente={t("p.sig")}>
        {POSTALES.map((p) => (
          <figure className={`postal postal-${p.forma}`} key={p.n}>
            {p.foto ? (
              <div className="postal-foto">
                <Foto clave={p.foto} idioma={idioma} sizes="(max-width: 900px) 92vw, 60vw" />
                <MarcaFoto clave={p.foto} idioma={idioma} />
              </div>
            ) : (
              <div className={`postal-foto postal-pendiente tono-${p.tono}`}>
                <span className="pend-k">{t("p.pend")}</span>
                <span className="pend-d">{t(`p.d${p.n}` as ClaveTexto)}</span>
              </div>
            )}
            <figcaption>{t(`p.c${p.n}` as ClaveTexto)}</figcaption>
          </figure>
        ))}
      </Carrusel>
      <div className="wrap facts">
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
          <b>12:00</b>
          <p>{t("fa.3")}</p>
        </div>
      </div>
    </section>
  );
}
