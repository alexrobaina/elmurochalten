import { dictionaries, type TextKey, type T } from "@/content/dictionaries";
import { mapLink, site } from "@/content/site";
import { book } from "@/app/actions";
import { linkWhatsapp } from "@/features/bookings/whatsapp";
import type { SiteData } from "@/lib/site-data";
import { emphasis } from "@/lib/emphasis";
import { INTL_LOCALE, type Locale } from "@/lib/i18n";
import { BookingWidget, type WidgetTexts } from "./BookingWidget";

export function BookingSection({ locale, t, data }: { locale: Locale; t: T; data: SiteData }) {
  const { config } = data;
  // The widget only gets its own texts, already in the page's locale and with the Config numbers filled in.
  const vars = { max: config.max_personas_reserva, tolerancia_min: config.tolerancia_min };
  const texts = Object.fromEntries(
    Object.keys(dictionaries[locale])
      .filter((k) => /^(w|e|t|wa)\./.test(k))
      .map((k) => [k, t(k as TextKey, vars)]),
  ) as WidgetTexts;
  return (
    <section className="reserve" id="reservar">
      <div className="wrap res-grid">
        <div>
          <span className="kicker">{t("r.k")}</span>
          <h2 className="res-title">{emphasis(t("r.t"))}</h2>
          <p className="res-lede">{t("r.p")}</p>
          <div className="res-list">
            <div>
              <span>{t("r.a")}</span>
              <span>{t("r.av", vars)}</span>
            </div>
            <div>
              <span>{t("r.b")}</span>
              <span>{t("r.bv")}</span>
            </div>
            <div>
              <span>{t("r.c")}</span>
              <span>{t("r.cv")}</span>
            </div>
          </div>
        </div>
        <div className="res-col">
          <div className="widget" id="widget">
            {data.bookingsEnabled && data.availability ? (
              <BookingWidget
                locale={locale}
                intlLocale={INTL_LOCALE[locale]}
                availability={data.availability}
                config={{
                  max_personas_reserva: config.max_personas_reserva,
                  dias_reserva_max: config.dias_reserva_max,
                  minutos_anticipacion_min: config.minutos_anticipacion_min,
                  tolerancia_min: config.tolerancia_min,
                }}
                whatsapp={config.whatsapp}
                map={mapLink}
                address={`${site.name}, ${site.address.street}, ${site.address.locality}`}
                texts={texts}
                action={book}
              />
            ) : (
              // Without Horarios, Mesas or Config the widget can't be built: the fallback is WhatsApp (AD-18).
              <div className="ticket ticket-wa" role="status">
                <h3>{t("t.title")}</h3>
                <p>{t("e.service_unavailable")}</p>
                <a className="btn btn-wa" href={linkWhatsapp(config.whatsapp, t("wa.simple"))} target="_blank" rel="noopener">
                  {t("t.wa")}
                  <span className="sr-only"> {t("w.abreWa")}</span>
                </a>
              </div>
            )}
          </div>
          <p className="res-midday">{t("r.mediodia")}</p>
        </div>
      </div>
    </section>
  );
}
