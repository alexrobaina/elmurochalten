import type { T } from "@/content/dictionaries";
import { esClaveImagen, hayReferencias, imagen, urlPorDefecto, type ClaveImagen } from "@/content/images";
import type { SeccionVista } from "@/features/menu/types";
import { formatearPrecio } from "@/lib/money";
import { enfasis } from "@/lib/emphasis";
import type { Idioma } from "@/lib/i18n";
import { Foto } from "./Photo";
import { IndiceActivo } from "./ActiveMenuIndex";

const dosDigitos = (n: number) => String(n).padStart(2, "0");

export function Carta({ idioma, t, secciones }: { idioma: Idioma; t: T; secciones: SeccionVista[] | null }) {
  // Las miniaturas no llevan la marca una por una (AD-11): se avisa en la nota de la carta.
  const conReferencias = hayReferencias((secciones ?? []).flatMap((s) => s.platos.map((p) => p.foto)).filter(esClaveImagen));
  return (
    <section className="carta on-paper" id="carta">
      <div className="wrap">
        <div className="carta-top">
          <h2>{enfasis(t("c.t"))}</h2>
          <p>
            {t("c.p")} <span className="solo-hover">{t("c.hover")}</span>
          </p>
        </div>
        {secciones === null ? (
          <p className="carta-aviso" role="status">
            {t("c.aviso")}
          </p>
        ) : (
          <div className="carta-grid">
            <nav className="cindex" id="cindex" aria-label={t("c.indice")}>
              {secciones.map((s, n) => (
                <a key={s.id} href={`#cat-${s.id}`} data-n={n} className={n === 0 ? "active" : undefined}>
                  <small>{dosDigitos(n + 1)}</small>
                  {s.nombre}
                </a>
              ))}
            </nav>
            <div id="cgroups">
              {secciones.map((s, n) => (
                <div className="cgroup" id={`cat-${s.id}`} data-n={n} key={s.id}>
                  <h3>
                    <small>{dosDigitos(n + 1)}</small>
                    {s.nombre}
                  </h3>
                  {s.platos.map((p) => {
                    const foto = p.foto as ClaveImagen | undefined;
                    return (
                      <div
                        className={`dish${foto ? " has-photo" : ""}`}
                        key={p.id}
                        data-img={foto ? urlPorDefecto(foto) : undefined}
                        data-origen={foto ? imagen(foto).origen : undefined}
                      >
                        <span className="thumb">{foto && <Foto clave={foto} idioma={idioma} sizes="84px" alt="" />}</span>
                        <span className="dn">
                          {p.nombre}
                          {p.veggie && <span className="tag">{t("c.veggie")}</span>}
                        </span>
                        <span className="dp">{formatearPrecio(p.precio)}</span>
                        {p.bajada && <span className="ds">{p.bajada}</span>}
                      </div>
                    );
                  })}
                </div>
              ))}
            </div>
            <IndiceActivo />
          </div>
        )}
        <p className="carta-note">
          {t("c.note")}
          {conReferencias && ` · ${t("refs")}`}
        </p>
      </div>
      <div className="peek" id="peek" aria-hidden="true">
        {/* eslint-disable-next-line @next/next/no-img-element -- la vista previa la completa Movimiento */}
        <img id="peekImg" alt="" />
        <span className="ref" id="peekRef" hidden>
          {t("ref")}
        </span>
      </div>
    </section>
  );
}
