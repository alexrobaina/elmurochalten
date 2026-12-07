import type { TextKey, T } from "@/content/dictionaries";
import type { ImageKey } from "@/content/images";
import { seasons } from "@/content/site";
import { emphasis } from "@/lib/emphasis";
import type { Locale } from "@/lib/i18n";
import { Carousel } from "./Carousel";
import { Photo, PhotoMark } from "./Photo";

// El lugar: postales de la casa en un carrusel. La primera es la foto real del salón; las demás son marcos
// "Foto pendiente" con la indicación para la sesión de fotos, hasta que El Muro las haga.
// Para sumar una foto: agregarla en fotos/ y en images.ts, correr `npm run images` y poner su clave en `foto`.
const POSTCARDS: { n: 1 | 2 | 3 | 4 | 5; shape: "h" | "v"; photo?: ImageKey; tone?: "peach" | "pink" | "paper" }[] = [
  { n: 1, shape: "h", photo: "salon" },
  { n: 2, shape: "v", tone: "peach" },
  { n: 3, shape: "v", tone: "paper" },
  { n: 4, shape: "h", tone: "pink" },
  { n: 5, shape: "v", tone: "peach" },
];

export function Place({ locale, t }: { locale: Locale; t: T }) {
  return (
    <section className="place" id="lugar" aria-labelledby="place-title">
      <header className="wrap place-head">
        <span className="kicker">{t("p.k")}</span>
        <h2 id="place-title">{emphasis(t("p.t"))}</h2>
      </header>
      <Carousel label={t("p.reg")} previous={t("p.ant")} next={t("p.sig")}>
        {POSTCARDS.map((p) => (
          <figure className={`postal postal-${p.shape}`} key={p.n}>
            {p.photo ? (
              <div className="postal-photo">
                <Photo photoKey={p.photo} locale={locale} sizes="(max-width: 900px) 92vw, 60vw" />
                <PhotoMark photoKey={p.photo} locale={locale} />
              </div>
            ) : (
              <div className={`postal-photo postal-pending tone-${p.tone}`}>
                <span className="pending-k">{t("p.pend")}</span>
                <span className="pending-d">{t(`p.d${p.n}` as TextKey)}</span>
              </div>
            )}
            <figcaption>{t(`p.c${p.n}` as TextKey)}</figcaption>
          </figure>
        ))}
      </Carousel>
      <div className="wrap facts">
        <div className="fact">
          <b className="countup" data-to={seasons}>
            {seasons}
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
