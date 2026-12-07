import type { TextKey, T } from "@/content/dictionaries";
import type { ImageKey } from "@/content/images";
import { emphasis } from "@/lib/emphasis";
import type { Locale } from "@/lib/i18n";
import { Photo, PhotoMark } from "./Photo";

// A day at El Muro: four moments you scroll through sideways (desktop) or downwards (phone).
// Each panel is a page of the day: the sky colour at that hour, the text and a small window with the dish.
// From 12:00 to 22:30, El Muro's opening hours. Behind the window the sun peeks out: high at noon, to the side in the
// afternoon, low at sunset, and at night it's the moon.
const PANELS: { time: string; n: 1 | 2 | 3 | 4; photo: ImageKey }[] = [
  { time: "12:00", n: 1, photo: "goulash" },
  { time: "14:00", n: 2, photo: "cordero-asador" },
  { time: "18:00", n: 3, photo: "bife" },
  { time: "21:00", n: 4, photo: "locro" },
];

// "12:00" → big hour and small minutes, like a printed timetable.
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
