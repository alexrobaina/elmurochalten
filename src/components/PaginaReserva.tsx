// Página de la reserva (AD-5, EXPERIENCE.md · Página de la reserva): se abre desde el link del mail, en el
// idioma de la reserva. El GET solo muestra; cancela únicamente el POST del botón "Cancelar reserva".
// Cinco estados: vigente, ya cancelada, ya pasó, link inválido y error de servicio. Nunca el número de mesa.
import { connection } from "next/server";
import { traductor, type T } from "@/content/dictionaries";
import { urlFotoMesa } from "@/content/images";
import { linkMapa } from "@/content/site";
import { linkWhatsappReserva } from "@/features/avisos/servicio";
import { getConfig } from "@/features/config/servicio";
import { CONFIG_POR_DEFECTO } from "@/features/config/tipos";
import { verReserva, type VistaReserva } from "@/features/reservas/servicio";
import { linkWhatsapp } from "@/features/reservas/whatsapp";
import { cancelar } from "@/app/acciones";
import { getRepos, getServiciosReserva } from "@/lib/container";
import { formatearFecha } from "@/lib/fechas";
import { LOCALE, RUTA, type Idioma } from "@/lib/i18n";
import { log } from "@/lib/log";
import { CancelarReserva } from "./CancelarReserva";
import { Arco } from "./Logo";

/** El marco de la página: también es el fallback mientras llega la reserva. */
export function MarcoReserva({ idioma, children }: { idioma: Idioma; children?: React.ReactNode }) {
  const t = traductor(idioma);
  return (
    <main className="rv">
      <a className="brand rv-brand" href={RUTA[idioma]} aria-label={t("brand.aria")}>
        <Arco />
        <b>el Muro</b>
      </a>
      <div className="rv-card">
        <h1>{t("rv.t")}</h1>
        {children}
      </div>
    </main>
  );
}

const otra = (idioma: Idioma, t: T) => (
  <a className="rv-link" href={`${RUTA[idioma]}#reservar`}>
    {t("rv.otra")}
  </a>
);

const botonWa = (href: string, t: T) => (
  <a className="rv-wa" href={href} target="_blank" rel="noopener">
    {t("t.whatsapp")}
    <span className="sr-only"> {t("w.abreWa")}</span>
  </a>
);

export async function PaginaReserva({ idioma, id, firma }: { idioma: Idioma; id: string; firma: string }) {
  await connection();
  const t = traductor(idioma);
  let vista: VistaReserva = { estado: "error" };
  let config = { ...CONFIG_POR_DEFECTO };
  try {
    const [deps, repos] = await Promise.all([getServiciosReserva(), getRepos()]);
    config = (await getConfig(repos.config)).config;
    if (deps) vista = await verReserva(id, firma, deps);
  } catch (error) {
    log({ evento: "pagina_reserva_fallida", reservaId: id, error });
  }

  const textos = {
    cancelar: t("t.cancelar"),
    cancelando: t("rv.cancelando"),
    cancelOk: t("rv.cancelOk"),
    cancelada: t("rv.cancelada"),
    pasada: t("rv.pasada"),
    invalido: t("rv.invalido"),
    error: t("rv.error"),
    otra: t("rv.otra"),
  };
  // Siempre el mismo componente en el mismo lugar: después del POST la página se vuelve a generar (la reserva ya
  // figura cancelada) y el estado de la acción se conserva para decir "Cancelamos tu reserva".
  const tarjeta = (contenido: React.ReactNode, acciones?: React.ReactNode) => (
    <MarcoReserva idioma={idioma}>
      <CancelarReserva accion={cancelar} id={id} firma={firma} textos={textos} hrefOtra={`${RUTA[idioma]}#reservar`} vigente={vista.estado === "vigente"} acciones={acciones}>
        {contenido}
      </CancelarReserva>
    </MarcoReserva>
  );

  if (vista.estado === "invalido" || vista.estado === "error") {
    return tarjeta(
      <>
        <p className="rv-msg">{t(vista.estado === "invalido" ? "rv.invalido" : "rv.error")}</p>
        <div className="rv-acc">{botonWa(linkWhatsapp(config.whatsapp, t("wa.simple")), t)}</div>
      </>,
    );
  }

  const r = vista.reserva;
  if (vista.estado !== "vigente") {
    return tarjeta(
      <>
        <p className="rv-msg">{t(vista.estado === "cancelada" ? "rv.cancelada" : "rv.pasada")}</p>
        <div className="rv-acc">{otra(idioma, t)}</div>
      </>,
    );
  }

  const dia = formatearFecha(r.fecha, LOCALE[idioma], { weekday: "long", day: "numeric", month: "long" }).replace(",", "");
  const personas = `${r.personas} ${t(r.personas === 1 ? "w.p1" : "w.pn")}`;
  const foto = urlFotoMesa(vista.foto);
  const wa = linkWhatsappReserva(config.whatsapp, r);
  return tarjeta(
    <>
      <dl className="t-datos">
        <dt>{t("t.dia")}</dt>
        <dd>{dia}</dd>
        <dt>{t("t.hora")}</dt>
        <dd>{r.hora}</dd>
        <dt>{t("t.mesa")}</dt>
        <dd>{r.compartida ? `${personas} · ${t("w.compartida")}` : personas}</dd>
        <dt>{t("t.nombre")}</dt>
        <dd>{r.nombre}</dd>
      </dl>
      <p className="t-tol">{t("t.tolerancia", { tolerancia_min: config.tolerancia_min })}</p>
      {r.compartida && (
        <div className="t-comp">
          {/* eslint-disable-next-line @next/next/no-img-element -- la foto ya está optimizada (scripts/optimize-images.mjs) */}
          {foto ? <img src={foto} alt="" width={84} height={63} /> : null}
          <span>{t("t.compartida")}</span>
        </div>
      )}
    </>,
    <>
      {botonWa(wa, t)}
      <a className="rv-link" href={linkMapa} target="_blank" rel="noopener">
        {t("t.llegar")}
        <span className="sr-only"> {t("w.abreMapa")}</span>
      </a>
    </>,
  );
}
