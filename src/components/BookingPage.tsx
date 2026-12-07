// Página de la reserva (AD-5, EXPERIENCE.md · Página de la reserva): se abre desde el link del mail, en el
// idioma de la reserva. El GET solo muestra; cancela únicamente el POST del botón "Cancelar reserva".
// Cinco estados: vigente, ya cancelada, ya pasó, link inválido y error de servicio. Nunca el número de mesa.
import { connection } from "next/server";
import { translator, type T } from "@/content/dictionaries";
import { tablePhotoUrl } from "@/content/images";
import { mapLink } from "@/content/site";
import { bookingReplyWhatsappLink } from "@/features/notices/service";
import { getConfig } from "@/features/config/service";
import { DEFAULT_CONFIG } from "@/features/config/types";
import { viewBooking, type BookingView } from "@/features/bookings/service";
import { linkWhatsapp } from "@/features/bookings/whatsapp";
import { cancel } from "@/app/actions";
import { getRepos, getBookingDeps } from "@/lib/container";
import { formatDate } from "@/lib/dates";
import { INTL_LOCALE, HOME_PATH, type Locale } from "@/lib/i18n";
import { log } from "@/lib/log";
import { CancelBooking } from "./CancelBooking";
import { Arch } from "./Logo";

/** El marco de la página: también es el fallback mientras llega la reserva. */
export function BookingFrame({ locale, children }: { locale: Locale; children?: React.ReactNode }) {
  const t = translator(locale);
  return (
    <main className="rv">
      <a className="brand rv-brand" href={HOME_PATH[locale]} aria-label={t("brand.aria")}>
        <Arch />
        <b>el Muro</b>
      </a>
      <div className="rv-card">
        <h1>{t("rv.t")}</h1>
        {children}
      </div>
    </main>
  );
}

const other = (locale: Locale, t: T) => (
  <a className="rv-link" href={`${HOME_PATH[locale]}#reservar`}>
    {t("rv.otra")}
  </a>
);

const waButton = (href: string, t: T) => (
  <a className="rv-wa" href={href} target="_blank" rel="noopener">
    {t("t.whatsapp")}
    <span className="sr-only"> {t("w.abreWa")}</span>
  </a>
);

export async function BookingPage({ locale, id, signature }: { locale: Locale; id: string; signature: string }) {
  await connection();
  const t = translator(locale);
  let view: BookingView = { status: "error" };
  let config = { ...DEFAULT_CONFIG };
  try {
    const [deps, repos] = await Promise.all([getBookingDeps(), getRepos()]);
    config = (await getConfig(repos.config)).config;
    if (deps) view = await viewBooking(id, signature, deps);
  } catch (error) {
    log({ event: "pagina_reserva_fallida", bookingId: id, error });
  }

  const texts = {
    cancel: t("t.cancelar"),
    cancelling: t("rv.cancelando"),
    cancelOk: t("rv.cancelOk"),
    cancelled: t("rv.cancelada"),
    past: t("rv.pasada"),
    invalid: t("rv.invalido"),
    error: t("rv.error"),
    other: t("rv.otra"),
  };
  // Siempre el mismo componente en el mismo lugar: después del POST la página se vuelve a generar (la reserva ya
  // figura cancelada) y el estado de la acción se conserva para decir "Cancelamos tu reserva".
  const card = (content: React.ReactNode, actions?: React.ReactNode) => (
    <BookingFrame locale={locale}>
      <CancelBooking action={cancel} id={id} signature={signature} texts={texts} otherHref={`${HOME_PATH[locale]}#reservar`} current={view.status === "vigente"} actions={actions}>
        {content}
      </CancelBooking>
    </BookingFrame>
  );

  if (view.status === "invalido" || view.status === "error") {
    return card(
      <>
        <p className="rv-msg">{t(view.status === "invalido" ? "rv.invalido" : "rv.error")}</p>
        <div className="rv-acc">{waButton(linkWhatsapp(config.whatsapp, t("wa.simple")), t)}</div>
      </>,
    );
  }

  const r = view.booking;
  if (view.status !== "vigente") {
    return card(
      <>
        <p className="rv-msg">{t(view.status === "cancelada" ? "rv.cancelada" : "rv.pasada")}</p>
        <div className="rv-acc">{other(locale, t)}</div>
      </>,
    );
  }

  const day = formatDate(r.date, INTL_LOCALE[locale], { weekday: "long", day: "numeric", month: "long" }).replace(",", "");
  const partySize = `${r.partySize} ${t(r.partySize === 1 ? "w.p1" : "w.pn")}`;
  const photo = tablePhotoUrl(view.photo);
  const wa = bookingReplyWhatsappLink(config.whatsapp, r);
  return card(
    <>
      <dl className="t-datos">
        <dt>{t("t.dia")}</dt>
        <dd>{day}</dd>
        <dt>{t("t.hora")}</dt>
        <dd>{r.time}</dd>
        <dt>{t("t.mesa")}</dt>
        <dd>{r.shared ? `${partySize} · ${t("w.compartida")}` : partySize}</dd>
        <dt>{t("t.nombre")}</dt>
        <dd>{r.name}</dd>
      </dl>
      <p className="t-tol">{t("t.tolerancia", { tolerancia_min: config.tolerancia_min })}</p>
      {r.shared && (
        <div className="t-comp">
          {/* eslint-disable-next-line @next/next/no-img-element -- la foto ya está optimizada (scripts/optimize-images.mjs) */}
          {photo ? <img src={photo} alt="" width={84} height={63} /> : null}
          <span>{t("t.compartida")}</span>
        </div>
      )}
    </>,
    <>
      {waButton(wa, t)}
      <a className="rv-link" href={mapLink} target="_blank" rel="noopener">
        {t("t.llegar")}
        <span className="sr-only"> {t("w.abreMapa")}</span>
      </a>
    </>,
  );
}
