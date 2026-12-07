import { dictionaries, type ClaveTexto, type T } from "@/content/dictionaries";
import { linkMapa, site } from "@/content/site";
import { reservar } from "@/app/actions";
import { linkWhatsapp } from "@/features/bookings/whatsapp";
import type { DatosSitio } from "@/lib/site-data";
import { enfasis } from "@/lib/emphasis";
import { LOCALE, type Idioma } from "@/lib/i18n";
import { WidgetReserva, type TextosWidget } from "./BookingWidget";

export function Reservas({ idioma, t, datos }: { idioma: Idioma; t: T; datos: DatosSitio }) {
  const { config } = datos;
  // Al widget le llegan solo sus textos, ya en el idioma de la página y con las cifras de Config puestas.
  const vars = { max: config.max_personas_reserva, tolerancia_min: config.tolerancia_min };
  const textos = Object.fromEntries(
    Object.keys(dictionaries[idioma])
      .filter((k) => /^(w|e|t|wa)\./.test(k))
      .map((k) => [k, t(k as ClaveTexto, vars)]),
  ) as TextosWidget;
  return (
    <section className="reserve" id="reservar">
      <div className="wrap res-grid">
        <div>
          <span className="kicker">{t("r.k")}</span>
          <h2 className="res-title">{enfasis(t("r.t"))}</h2>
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
            {datos.reservasDisponibles && datos.ventana ? (
              <WidgetReserva
                idioma={idioma}
                locale={LOCALE[idioma]}
                ventana={datos.ventana}
                config={{
                  max_personas_reserva: config.max_personas_reserva,
                  dias_reserva_max: config.dias_reserva_max,
                  minutos_anticipacion_min: config.minutos_anticipacion_min,
                  tolerancia_min: config.tolerancia_min,
                }}
                whatsapp={config.whatsapp}
                mapa={linkMapa}
                direccion={`${site.nombre}, ${site.direccion.calle}, ${site.direccion.localidad}`}
                textos={textos}
                accion={reservar}
              />
            ) : (
              // Sin Horarios, Mesas o Config no se puede armar el widget: la salida es WhatsApp (AD-18).
              <div className="ticket ticket-wa" role="status">
                <h3>{t("t.title")}</h3>
                <p>{t("e.servicio_no_disponible")}</p>
                <a className="btn btn-wa" href={linkWhatsapp(config.whatsapp, t("wa.simple"))} target="_blank" rel="noopener">
                  {t("t.wa")}
                  <span className="sr-only"> {t("w.abreWa")}</span>
                </a>
              </div>
            )}
          </div>
          <p className="res-mediodia">{t("r.mediodia")}</p>
        </div>
      </div>
    </section>
  );
}
