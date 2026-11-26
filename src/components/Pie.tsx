import type { T } from "@/content/dictionaries";
import { site, temporadas } from "@/content/site";
import type { Config } from "@/features/config/tipos";
import type { Idioma } from "@/lib/i18n";
import { Idiomas } from "./Idiomas";

export function Pie({ idioma, t, config, conReferencias }: { idioma: Idioma; t: T; config: Config; conReferencias: boolean }) {
  const horario = config[`horario_atencion_${idioma}`] || config.horario_atencion_es;
  const { lat, lng } = site.coordenadas;
  const mapa = `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(`${site.nombre}, ${site.direccion.calle}, ${site.direccion.localidad}`)}&center=${lat},${lng}`;
  return (
    <footer className="foot">
      <div className="wrap foot-grid">
        <div>
          <small>{t("ft.d")}</small>
          <p>
            {site.direccion.calle}
            <br />
            {site.direccion.localidad}, {site.direccion.provincia}
            <br />
            <a href={mapa} target="_blank" rel="noopener">
              {t("ft.mapa")}
            </a>
          </p>
        </div>
        <div>
          <small>{t("ft.h")}</small>
          <p>
            {horario && (
              <>
                <span style={{ whiteSpace: "pre-line" }}>{horario}</span>
                <br />
              </>
            )}
            <span>{t("ft.ht")}</span>
          </p>
        </div>
        {(config.whatsapp || config.instagram || config.mail_restaurante) && (
        <div>
          <small>{t("ft.c")}</small>
          <p>
            {config.whatsapp && (
              <>
                <a href={`https://wa.me/${config.whatsapp}`} target="_blank" rel="noopener">
                  WhatsApp
                </a>
                <br />
              </>
            )}
            {config.instagram && (
              <>
                <a href={config.instagram} target="_blank" rel="noopener">
                  Instagram
                </a>
                <br />
              </>
            )}
            {config.mail_restaurante && <a href={`mailto:${config.mail_restaurante}`}>{config.mail_restaurante}</a>}
          </p>
        </div>
        )}
        <div>
          <small>{t("ft.i")}</small>
          <Idiomas idioma={idioma} etiqueta={t("lang.aria")} />
        </div>
      </div>
      <div className="foot-word" id="footWord" aria-hidden="true">
        {"el ".split("").map((c, i) => (c === " " ? " " : <span className="ch" key={i}>{c}</span>))}
        <em>
          {"Muro".split("").map((c, i) => (
            <span className="ch" key={i}>
              {c}
            </span>
          ))}
        </em>
      </div>
      <div className="wrap foot-bottom">
        <span>{t("ft.thanks", { n: temporadas })}</span>
        <span>
          {conReferencias ? t("ft.creditsRef") : t("ft.credits")} {t("ft.web")}
        </span>
      </div>
    </footer>
  );
}
