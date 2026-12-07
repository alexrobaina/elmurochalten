import { traductor } from "@/content/dictionaries";
import { enfasis } from "@/lib/emphasis";
import { RUTA, type Idioma } from "@/lib/i18n";
import { Idiomas } from "./LanguageSwitcher";
import { Arco } from "./Logo";

export function NoEncontrada({ idioma }: { idioma: Idioma }) {
  const t = traductor(idioma);
  return (
    <main className="wrap notfound">
      <a className="brand" href={RUTA[idioma]} aria-label={t("brand.aria")}>
        <Arco />
        <b>el Muro</b>
      </a>
      <h1>{enfasis(t("nf.title"))}</h1>
      <p>{t("nf.text")}</p>
      <div>
        <a className="btn btn-amber" href={RUTA[idioma]}>
          <span>{t("nf.back")}</span> <span className="arr" aria-hidden="true">→</span>
        </a>
      </div>
      <Idiomas idioma={idioma} etiqueta={t("lang.aria")} />
    </main>
  );
}
