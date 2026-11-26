import { dictionaries, type ClaveTexto, type T } from "@/content/dictionaries";
import { reservar } from "@/app/acciones";
import { linkGrupoWhatsapp, linkWhatsapp } from "@/features/reservas/whatsapp";
import type { DatosSitio } from "@/lib/datos";
import { enfasis } from "@/lib/enfasis";
import { LOCALE, type Idioma } from "@/lib/i18n";
import { WidgetReserva, type TextosWidget } from "./WidgetReserva";

export function Reservas({ idioma, t, datos }: { idioma: Idioma; t: T; datos: DatosSitio }) {
  const { config } = datos;
  // Al widget le llegan solo sus textos, ya en el idioma de la página.
  const textos = Object.fromEntries(
    Object.entries(dictionaries[idioma]).filter(([k]) => /^(w|e|t)\./.test(k)).map(([k]) => [k, t(k as ClaveTexto, { max: config.max_personas_reserva })]),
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
              <span>{t("r.av")}</span>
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
        <div className="widget" id="widget">
          {datos.reservasDisponibles ? (
          <WidgetReserva
            idioma={idioma}
            locale={LOCALE[idioma]}
            horarios={datos.horarios}
            config={{
              capacidad_salon: config.capacidad_salon,
              max_personas_reserva: config.max_personas_reserva,
              dias_reserva_max: config.dias_reserva_max,
              minutos_anticipacion_min: config.minutos_anticipacion_min,
            }}
            linkGrupo={linkGrupoWhatsapp(config.whatsapp, config.max_personas_reserva, idioma)}
            textos={textos}
            accion={reservar}
          />
          ) : (
            // Sin Horarios ni Config no se puede armar el widget: la salida es WhatsApp (AD-18).
            <div className="ticket" role="status">
              <h3>{t("t.title")}</h3>
              <p>{t("e.servicio_no_disponible")}</p>
              <a className="btn btn-wa" href={linkWhatsapp(config.whatsapp, t("wa.simple"))} target="_blank" rel="noopener">
                {t("t.wa")} <span className="arr" aria-hidden="true">→</span>
              </a>
            </div>
          )}
        </div>
      </div>
    </section>
  );
}
