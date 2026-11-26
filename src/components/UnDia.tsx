import type { ClaveTexto, T } from "@/content/dictionaries";
import type { ClaveImagen } from "@/content/images";
import { enfasis } from "@/lib/enfasis";
import type { Idioma } from "@/lib/i18n";
import { Foto, MarcaFoto } from "./Foto";

const PANELES: { hora: string; n: 1 | 2 | 3 | 4; foto: ClaveImagen }[] = [
  { hora: "07:00", n: 1, foto: "empanadas" },
  { hora: "13:00", n: 2, foto: "goulash" },
  { hora: "18:00", n: 3, foto: "torre-atardecer" },
  { hora: "21:00", n: 4, foto: "lomo" },
];

export function UnDia({ idioma, t }: { idioma: Idioma; t: T }) {
  return (
    <section className="day" id="dia" aria-label={t("d.k")}>
      <div className="day-head">
        <span className="kicker" style={{ color: "#8C4A1A" }}>
          {t("d.k")}
        </span>
      </div>
      <div className="orb" id="orb" aria-hidden="true" />
      <div className="day-track" id="dayTrack">
        {PANELES.map((p) => (
          <article className={`panel p${p.n}`} key={p.n}>
            <div className="pcopy">
              <span className="ptime">{p.hora}</span>
              <span className="plabel">{t(`d${p.n}.l` as ClaveTexto)}</span>
              <h3>{enfasis(t(`d${p.n}.t` as ClaveTexto))}</h3>
              <p>{t(`d${p.n}.p` as ClaveTexto)}</p>
            </div>
            <div className="pmedia">
              <Foto clave={p.foto} idioma={idioma} sizes="(max-width: 900px) 100vw, 50vw" />
              <MarcaFoto clave={p.foto} idioma={idioma} />
            </div>
          </article>
        ))}
      </div>
      <div className="day-progress" id="dayProgress">
        <i />
      </div>
    </section>
  );
}
