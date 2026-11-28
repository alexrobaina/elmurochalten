// Ventana del widget (AD-15): consultarVentana de 1 a max_personas_reserva, calculada en el servidor con las
// lecturas cacheadas. Puede estar hasta 60 s atrasada (AD-10); lo que decide el cupo es la lectura sin caché
// de crearReserva. Cada escritura vence `hoja:reservas` con updateTag y la página se regenera.
import { cacheLife, cacheTag } from "next/cache";
import { getConfig } from "@/features/config/servicio";
import type { VentanaPorPersonas } from "@/features/reservas/contrato";
import { ventanaPorPersonas } from "@/features/reservas/mesas";
import { urlFotoMesa } from "@/content/images";
import { getRepos, getServiciosReserva } from "./container";
import { log } from "./log";
import { TAGS } from "./tags";

/** Cambia las claves de foto de la ventana por su URL: al navegador nunca le llegan datos de Mesas. */
export function conUrlsDeFoto(v: VentanaPorPersonas): VentanaPorPersonas {
  return Object.fromEntries(
    Object.entries(v).map(([p, { grupoGrande, dias }]) => [
      p,
      { grupoGrande, dias: dias.map((d) => (d.foto ? { ...d, foto: urlFotoMesa(d.foto) } : d)) },
    ]),
  );
}

/** null: la planilla no respondió o faltan servicios; el widget ofrece WhatsApp (AD-18). */
export async function cargarVentana(): Promise<VentanaPorPersonas | null> {
  "use cache: remote";
  cacheTag(TAGS.reservas, TAGS.bloqueos, TAGS.mesas, TAGS.horarios, TAGS.config);
  try {
    const [repos, servicios] = await Promise.all([getRepos(), getServiciosReserva()]);
    const [{ config, disponible }, horarios, snapshot] = await Promise.all([
      getConfig(repos.config),
      repos.horarios.leerHorarios(),
      repos.reservas.leerSnapshot(),
    ]);
    if (!servicios || !disponible || !horarios.ok || !snapshot.ok) {
      cacheLife({ stale: 60, revalidate: 60, expire: 300 });
      return null;
    }
    cacheLife({ stale: 60, revalidate: 60, expire: 60 * 60 * 24 });
    return conUrlsDeFoto(ventanaPorPersonas({ horarios: horarios.data, config, ahora: new Date(), snapshot: snapshot.data }));
  } catch (error) {
    log({ evento: "ventana_no_disponible", error });
    cacheLife({ stale: 60, revalidate: 60, expire: 300 });
    return null;
  }
}
