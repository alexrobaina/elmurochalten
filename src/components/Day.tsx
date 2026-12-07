import type { TextKey, T } from "@/content/dictionaries";
import type { ImageKey } from "@/content/images";
import { emphasis } from "@/lib/emphasis";
import type { Locale } from "@/lib/i18n";
import { Photo, PhotoMark } from "./Photo";

// Un día en El Muro: cuatro momentos que se recorren de costado (escritorio) o hacia abajo (celular).
// Cada panel es una página del día: el color del cielo de esa hora, el texto y una ventana chica con el plato.
// De 12:00 a 22:30, el horario de El Muro. Detrás de la ventana asoma el sol: alto al mediodía, de costado a la tarde,
// bajo al atardecer y de noche es la luna.
const PANELS: { time: string; n: 1 | 2 | 3 | 4; photo: ImageKey }[] = [
  { time: "12:00", n: 1, photo: "goulash" },
  { time: "14:00", n: 2, photo: "cordero-asador" },
  { time: "18:00", n: 3, photo: "bife" },
  { time: "21:00", n: 4, photo: "locro" },
];

// "12:00" → la hora grande y los minutos chicos, como en un horario impreso.
function HourMark({ time }: { time: string }) {
  const [h, m] = time.split(":");
  return (
    <time className="ptime" dateTime={time}>
      <span className="ph-h">{Number(h)}</span>
      <span className="ph-m">{m}</span>
    </time>
  );
}

export function Day({ locale, t }: { locale: Locale; t: T }) {
  return (
    <section className="day" id="dia" aria-labelledby="day-title-heading">
      <div className="day-head">
        <h2 id="day-title-heading" className="day-title">
          {t("d.k")}
        </h2>
      </div>
      <div className="day-track" id="dayTrack">
        {PANELS.map((p) => (
          <article className={`panel p${p.n}`} key={p.n}>
            <div className="pcopy">
              <HourMark time={p.time} />
              <span className="plabel">{t(`d${p.n}.l` as TextKey)}</span>
              <h3>{emphasis(t(`d${p.n}.t` as TextKey))}</h3>
              <p>{t(`d${p.n}.p` as TextKey)}</p>
            </div>
            <div className="pwindow">
              <span className="sun" aria-hidden="true" />
              <div className="pmedia">
                <Photo photoKey={p.photo} locale={locale} sizes="(max-width: 900px) 92vw, 34vw" />
                <PhotoMark photoKey={p.photo} locale={locale} />
              </div>
            </div>
          </article>
        ))}
      </div>
      <div className="day-progress" id="dayProgress" aria-hidden="true">
        <i />
        <ol className="day-hours">
          {PANELS.map((p) => (
            <li key={p.n}>{p.time}</li>
          ))}
        </ol>
      </div>
    </section>
  );
}
