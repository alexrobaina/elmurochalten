import type { Locale } from "@/lib/i18n";
import type { Result } from "@/lib/result";

/** Un mail al cliente (AD-6). Remitente "El Muro"; `replyTo` es `mail_restaurante`. */
export type Mail = { to: string; replyTo?: string; subject: string; html: string; text: string; locale: Locale };

/** Canal mail: Resend en producción y preview (a MAIL_REDIRECT), log en local y tests. */
export interface Mailer {
  send(mail: Mail): Promise<Result<null, "mail_fallido">>;
}
