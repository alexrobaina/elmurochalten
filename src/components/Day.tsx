import type { ClaveTexto, T } from "@/content/dictionaries";
import type { ClaveImagen } from "@/content/images";
import { enfasis } from "@/lib/emphasis";
import type { Idioma } from "@/lib/i18n";
import { Foto, MarcaFoto } from "./Photo";

// Un día en El Muro: cuatro momentos que se recorren de costado (escritorio) o hacia abajo (celular).
// Cada panel es una página del día: el color del cielo de esa hora, el texto y una ventana chica con el plato.
// De 12:00 a 22:30, el horario de El Muro. Detrás de la ventana asoma el sol: alto al mediodía, de costado a la tarde,
// bajo al atardecer y de noche es la luna.
const PANELES: { hora: string; n: 1 | 2 | 3 | 4; foto: ClaveImagen }[] = [
  { hora: "12:00", n: 1, foto: "goulash" },
  { hora: "14:00", n: 2, foto: "cordero-asador" },
  { hora: "18:00", n: 3, foto: "bife" },
  { hora: "21:00", n: 4, foto: "locro" },
];

// "12:00" → la hora grande y los minutos chicos, como en un horario impreso.
function Hora({ hora }: { hora: string }) {
  const [h, m] = hora.split(":");
  return (
    <time className="ptime" dateTime={hora}>
      <span className="ph-h">{Number(h)}</span>
      <span className="ph-m">{m}</span>
    </time>
  );
}

export function UnDia({ idioma, t }: { idioma: Idioma; t: T }) {
  return (
    <section className="day" id="dia" aria-labelledby="dia-titulo">
      <div className="day-head">
        <h2 id="dia-titulo" className="day-title">
          {t("d.k")}
        </h2>
      </div>
      <div className="day-track" id="dayTrack">
        {PANELES.map((p) => (
          <article className={`panel p${p.n}`} key={p.n}>
            <div className="pcopy">
              <Hora hora={p.hora} />
              <span className="plabel">{t(`d${p.n}.l` as ClaveTexto)}</span>
              <h3>{enfasis(t(`d${p.n}.t` as ClaveTexto))}</h3>
              <p>{t(`d${p.n}.p` as ClaveTexto)}</p>
            </div>
            <div className="pventana">
              <span className="sol" aria-hidden="true" />
              <div className="pmedia">
                <Foto clave={p.foto} idioma={idioma} sizes="(max-width: 900px) 92vw, 34vw" />
                <MarcaFoto clave={p.foto} idioma={idioma} />
              </div>
            </div>
          </article>
        ))}
      </div>
      <div className="day-progress" id="dayProgress" aria-hidden="true">
        <i />
        <ol className="day-hours">
          {PANELES.map((p) => (
            <li key={p.n}>{p.hora}</li>
          ))}
        </ol>
      </div>
    </section>
  );
}
