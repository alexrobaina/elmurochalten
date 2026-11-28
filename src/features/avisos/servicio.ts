// avisar(evento, reserva, mesa) (AD-6): al cliente, por mail y en el idioma de la reserva.
// `mesa` ({ compartida, foto }) la resuelve features/reservas desde el mismo snapshot que usó la operación.
// Un fallo de mail no deshace nada: devuelve mail_fallido y quien llama escribe `aviso_error`.
import type { Config } from "@/features/config/tipos";
import { linkWhatsapp } from "@/features/reservas/whatsapp";
import type { Reserva } from "@/features/reservas/tipos";
import { texto } from "@/content/dictionaries";
import { formatearFecha } from "@/lib/fechas";
import { LOCALE } from "@/lib/i18n";
import { log } from "@/lib/log";
import { falla, type Resultado } from "@/lib/resultado";
import { linkMapa } from "@/content/site";
import type { Mailer } from "./puerto";
import { plantilla, type EventoAviso } from "./plantillas";

export type { EventoAviso } from "./plantillas";
export type MesaAviso = { compartida: boolean; foto?: string };

export type DepsAvisos = {
  mailer: Mailer;
  config: Pick<Config, "tolerancia_min" | "whatsapp" | "mail_restaurante">;
  /** linkCancelacion(reserva), ya con secreto y dominio. */
  linkReserva: (r: Reserva) => string;
  /** URL absoluta del JPEG de 600 px de una foto del manifiesto. */
  urlFotoMail: (clave: string) => string | undefined;
};

/** Mensaje de WhatsApp del cliente a El Muro sobre su reserva (mail, ticket y página de la reserva). */
export function linkWhatsappReserva(numero: string, r: Pick<Reserva, "fecha" | "hora" | "nombre" | "idioma">): string {
  const dia = formatearFecha(r.fecha, LOCALE[r.idioma], { weekday: "long", day: "numeric", month: "long" }).replace(",", "");
  return linkWhatsapp(numero, texto(r.idioma, "wa.tengo", { dia, hora: r.hora, nombre: r.nombre }));
}

export function crearAvisos({ mailer, config, linkReserva, urlFotoMail }: DepsAvisos) {
  return {
    async avisar(evento: EventoAviso, reserva: Reserva, mesa: MesaAviso): Promise<Resultado<null, "mail_fallido">> {
      try {
        const { asunto, html, texto: cuerpo } = plantilla(evento, {
          idioma: reserva.idioma,
          nombre: reserva.nombre,
          fecha: reserva.fecha,
          hora: reserva.hora,
          personas: reserva.personas,
          tolerancia: config.tolerancia_min,
          compartida: mesa.compartida,
          foto: mesa.foto ? urlFotoMail(mesa.foto) : undefined,
          linkReserva: linkReserva(reserva),
          linkWhatsapp: linkWhatsappReserva(config.whatsapp, reserva),
          linkMapa,
        });
        return await mailer.enviar({
          para: reserva.email,
          responderA: config.mail_restaurante || undefined,
          asunto,
          html,
          texto: cuerpo,
          idioma: reserva.idioma,
        });
      } catch (error) {
        log({ evento: "aviso_fallido", reservaId: reserva.id, aviso: evento, error });
        return falla("mail_fallido");
      }
    },
  };
}
