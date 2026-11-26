import { traductor } from "@/content/dictionaries";
import { esClaveImagen, hayReferencias, type ClaveImagen } from "@/content/images";
import { temporadas } from "@/content/site";
import type { DatosSitio } from "@/lib/datos";
import type { Idioma } from "@/lib/i18n";
import { structuredData } from "@/lib/structuredData";
import { Carta } from "./Carta";
import { ElLugar } from "./ElLugar";
import { Encabezado } from "./Encabezado";
import { Idiomas } from "./Idiomas";
import { Intro } from "./Intro";
import { Manifiesto } from "./Manifiesto";
import { Montana } from "./Montana";
import { Movimiento } from "./Movimiento";
import { Pie } from "./Pie";
import { PlatoDeLaCasa } from "./PlatoDeLaCasa";
import { Portada } from "./Portada";
import { Reservas } from "./Reservas";
import { UnDia } from "./UnDia";

// Fotos fijas de la página (las de la carta se suman desde la planilla).
const FIJAS: ClaveImagen[] = ["salon", "goulash", "fuego-nieve", "torre-atardecer", "empanadas", "lomo", "torre-bn"];

export function Sitio({ idioma, datos }: { idioma: Idioma; datos: DatosSitio }) {
  const t = traductor(idioma);
  const fotosCarta = (datos.carta ?? []).flatMap((s) => s.platos.map((p) => p.foto)).filter(esClaveImagen);
  const fotoDestacado = datos.destacado?.foto;
  const conReferencias = hayReferencias([...FIJAS, ...fotosCarta, ...(esClaveImagen(fotoDestacado) ? [fotoDestacado] : [])]);
  const idiomas = <Idiomas idioma={idioma} etiqueta={t("lang.aria")} />;
  const jsonLd = JSON.stringify(structuredData(idioma, datos)).replace(/</g, "\\u003c");
  return (
    <>
      <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: jsonLd }} />
      <a className="skip" href="#top">
        {t("skip")}
      </a>
      <Intro etiqueta={t("load.t")} n={temporadas} />
      <div className="grain" aria-hidden="true" />
      <Encabezado
        idioma={idioma}
        idiomas={idiomas}
        t={{
          "brand.aria": t("brand.aria"),
          "nav.aria": t("nav.aria"),
          "nav.dia": t("nav.dia"),
          "nav.carta": t("nav.carta"),
          "nav.lugar": t("nav.lugar"),
          "nav.reservar": t("nav.reservar"),
          "cta.mesa": t("cta.mesa"),
          "lang.aria": t("lang.aria"),
          "menu.abrir": t("menu.abrir"),
          "menu.cerrar": t("menu.cerrar"),
          "ov.dia": t("ov.dia"),
          "ov.res": t("ov.res"),
        }}
      />
      <main id="top" tabIndex={-1}>
        <Portada idioma={idioma} t={t} />
        <Manifiesto idioma={idioma} t={t} />
        <UnDia idioma={idioma} t={t} />
        <Carta idioma={idioma} t={t} secciones={datos.carta} />
        <PlatoDeLaCasa idioma={idioma} t={t} plato={datos.destacado} />
        <ElLugar idioma={idioma} t={t} />
        <Montana idioma={idioma} t={t} />
        <Reservas idioma={idioma} t={t} datos={datos} />
      </main>
      <Pie idioma={idioma} t={t} config={datos.config} conReferencias={conReferencias} />
      <Movimiento verLabel={t("cur.ver")} />
    </>
  );
}
