// avisar(evento, reserva, mesa) (AD-6): al cliente, por mail y en el idioma de la reserva.
// `mesa` ({ compartida, foto }) la resuelve features/bookings desde el mismo snapshot que usó la operación.
// Un fallo de mail no deshace nada: devuelve mail_fallido y quien llama escribe `aviso_error`.
import type { Config } from "@/features/config/types";
import { linkWhatsapp } from "@/features/bookings/whatsapp";
import type { Booking } from "@/features/bookings/types";
import { localize } from "@/content/dictionaries";
import { formatDate } from "@/lib/dates";
import { INTL_LOCALE } from "@/lib/i18n";
import { log } from "@/lib/log";
import { fail, type Result } from "@/lib/result";
import { mapLink } from "@/content/site";
import type { Mailer } from "./port";
import { template, type NoticeEvent } from "./templates";

export type { NoticeEvent } from "./templates";
export type NoticeTable = { shared: boolean; photo?: string };

export type NoticeDeps = {
  mailer: Mailer;
  config: Pick<Config, "tolerancia_min" | "whatsapp" | "mail_restaurante">;
  /** cancelLink(reserva), ya con secreto y dominio. */
  bookingLink: (r: Booking) => string;
  /** URL absoluta del JPEG de 600 px de una foto del manifiesto. */
  mailPhotoUrl: (key: string) => string | undefined;
};

/** Mensaje de WhatsApp del cliente a El Muro sobre su reserva (mail, ticket y página de la reserva). */
export function bookingReplyWhatsappLink(number: string, r: Pick<Booking, "date" | "time" | "name" | "locale">): string {
  const day = formatDate(r.date, INTL_LOCALE[r.locale], { weekday: "long", day: "numeric", month: "long" }).replace(",", "");
  return linkWhatsapp(number, localize(r.locale, "wa.tengo", { dia: day, hora: r.time, nombre: r.name }));
}

export function createNotices({ mailer, config, bookingLink, mailPhotoUrl }: NoticeDeps) {
  return {
    async notify(event: NoticeEvent, booking: Booking, table: NoticeTable): Promise<Result<null, "mail_fallido">> {
      try {
        const { subject, html, text: body } = template(event, {
          locale: booking.locale,
          name: booking.name,
          date: booking.date,
          time: booking.time,
          partySize: booking.partySize,
          grace: config.tolerancia_min,
          shared: table.shared,
          photo: table.photo ? mailPhotoUrl(table.photo) : undefined,
          bookingLink: bookingLink(booking),
          linkWhatsapp: bookingReplyWhatsappLink(config.whatsapp, booking),
          mapLink,
        });
        return await mailer.send({
          to: booking.email,
          replyTo: config.mail_restaurante || undefined,
          subject,
          html,
          text: body,
          locale: booking.locale,
        });
      } catch (error) {
        log({ event: "aviso_fallido", bookingId: booking.id, notice: event, error });
        return fail("mail_fallido");
      }
    },
  };
}
