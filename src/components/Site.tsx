import { traductor } from "@/content/dictionaries";
import { esClaveImagen, hayReferencias, type ClaveImagen } from "@/content/images";
import { temporadas } from "@/content/site";
import type { DatosSitio } from "@/lib/site-data";
import type { Idioma } from "@/lib/i18n";
import { structuredData } from "@/lib/structuredData";
import { Carta } from "./Menu";
import { ElLugar } from "./Place";
import { Encabezado } from "./Header";
import { Idiomas } from "./LanguageSwitcher";
import { Intro } from "./Intro";
import { Manifiesto } from "./Manifesto";
import { Montana } from "./Mountain";
import { Movimiento } from "./Motion";
import { Pie } from "./Footer";
import { Portada } from "./Hero";
import { Reservas } from "./BookingSection";
import { UnDia } from "./Day";

// Fotos fijas de la página (las de la carta se suman desde la planilla).
const FIJAS: ClaveImagen[] = ["fachada", "salon", "asador-patio", "locro", "goulash", "cordero-asador", "bife", "torre-bn"];

export function Sitio({ idioma, datos }: { idioma: Idioma; datos: DatosSitio }) {
  const t = traductor(idioma);
  const fotosCarta = (datos.carta ?? []).flatMap((s) => s.platos.map((p) => p.foto)).filter(esClaveImagen);
  const conReferencias = hayReferencias([...FIJAS, ...fotosCarta]);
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
        {/* El plato de la casa (PlatoDeLaCasa) sale de la página el 27/11/2026: no hay foto propia y se va a rehacer. */}
        <ElLugar idioma={idioma} t={t} />
        <Montana idioma={idioma} t={t} />
        <Reservas idioma={idioma} t={t} datos={datos} />
      </main>
      <Pie idioma={idioma} t={t} config={datos.config} conReferencias={conReferencias} />
      <Movimiento verLabel={t("cur.ver")} />
    </>
  );
}
