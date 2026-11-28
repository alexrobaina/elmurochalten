// Composición: la interfaz nunca importa un adaptador directo, los recibe armados desde acá.
// DATA_SOURCE=local usa datos de ejemplo, candado en memoria y mails al log; producción usa siempre la
// planilla, Upstash y Resend (AD-1, AD-12).
import type { CartaRepo } from "@/features/carta/puerto";
import type { ConfigRepo } from "@/features/config/puerto";
import type { HorariosRepo, ReservasRepo } from "@/features/reservas/puerto";
import type { DepsReservas } from "@/features/reservas/servicio";
import { urlFotoMail } from "@/content/images";
import { entorno, env, faltanParaReservar } from "./env";
import { log } from "./log";
import { SITE_URL } from "./sitio";

export type Repos = { carta: CartaRepo; config: ConfigRepo; horarios: HorariosRepo; reservas: ReservasRepo };

let repos: Promise<Repos> | undefined;

export function getRepos(): Promise<Repos> {
  return (repos ??= (async () => {
    const m = env().DATA_SOURCE === "sheets" ? await import("@/adapters/sheets") : await import("@/adapters/local");
    return { carta: m.cartaRepo, config: m.configRepo, horarios: m.horariosRepo, reservas: m.reservasRepo };
  })());
}

/** Secreto solo para DATA_SOURCE=local: los links de cancelación de desarrollo no sirven en otro lado. */
const SECRETO_LOCAL = "solo-desarrollo-local-no-usar-en-produccion";

let servicios: Promise<DepsReservas | null> | undefined;

/** Dependencias del servicio de reservas. null: falta configuración y el widget ofrece WhatsApp (AD-18). */
export function getServiciosReserva(): Promise<DepsReservas | null> {
  return (servicios ??= (async () => {
    const e = env();
    const faltan = faltanParaReservar(e);
    if (faltan.length) {
      log({ evento: "reservas_sin_configurar", faltan });
      return null;
    }
    const { reservas } = await getRepos();
    const base = { repo: reservas, entorno: entorno(e), base: SITE_URL, urlFotoMail };
    if (e.DATA_SOURCE === "local") {
      const [{ candadoMemoria }, { mailerLog }] = await Promise.all([import("@/adapters/lock/memoria"), import("@/adapters/mail/log")]);
      // Un solo candado por proceso, aunque Next cargue este módulo más de una vez.
      const g = globalThis as typeof globalThis & { __elMuroCandado?: ReturnType<typeof candadoMemoria> };
      return { ...base, candado: (g.__elMuroCandado ??= candadoMemoria()), mailer: mailerLog(), secreto: e.RESERVAS_SECRET ?? SECRETO_LOCAL };
    }
    const [{ candadoUpstash }, { mailerResend }] = await Promise.all([import("@/adapters/lock/upstash"), import("@/adapters/mail/resend")]);
    return {
      ...base,
      candado: candadoUpstash(e.UPSTASH_REDIS_REST_URL!, e.UPSTASH_REDIS_REST_TOKEN!),
      mailer: mailerResend({ apiKey: e.RESEND_API_KEY!, from: e.MAIL_FROM!, redirigirA: e.VERCEL_ENV === "production" ? undefined : e.MAIL_REDIRECT }),
      secreto: e.RESERVAS_SECRET!,
    };
  })());
}
