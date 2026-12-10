import type { T } from "@/content/dictionaries";
import { mapLink, site, seasons } from "@/content/site";
import type { Config } from "@/features/config/types";
import type { Locale } from "@/lib/i18n";
import { LanguageSwitcher } from "./LanguageSwitcher";

export function Footer({
  locale,
  t,
  config,
  locales,
  withReferencePhotos,
}: {
  locale: Locale;
  t: T;
  config: Config;
  /** The site's enabled languages (AD-9). */
  locales: readonly Locale[];
  withReferencePhotos: boolean;
}) {
  const schedule = config[`horario_atencion_${locale}`] || config.horario_atencion_es;
  const map = mapLink;
  return (
    <footer className="foot">
      <div className="wrap foot-grid">
        <div>
          <small>{t("ft.d")}</small>
          <p>
            {site.address.street}
            <br />
            {site.address.locality}, {site.address.province}
            <br />
            <a href={map} target="_blank" rel="noopener">
              {t("ft.mapa")}
            </a>
          </p>
        </div>
        <div>
          <small>{t("ft.h")}</small>
          <p>
            {schedule && (
              <>
                <span style={{ whiteSpace: "pre-line" }}>{schedule}</span>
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
        {locales.length > 1 ? (
          <div>
            <small>{t("ft.i")}</small>
            <LanguageSwitcher locale={locale} label={t("lang.aria")} locales={locales} />
          </div>
        ) : null}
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
        <span>{t("ft.thanks", { n: seasons })}</span>
        <span>
          {withReferencePhotos ? t("ft.creditsRef") : t("ft.credits")} {t("ft.web")}
        </span>
      </div>
    </footer>
  );
}
