import type { Locale } from "@/lib/i18n";
import type { Result } from "@/lib/result";

/** An email to the customer (AD-6). Sender "El Muro"; `replyTo` is `mail_restaurante`. */
export type Mail = { to: string; replyTo?: string; subject: string; html: string; text: string; locale: Locale };

/** Mail channel: Resend in production and preview (to MAIL_REDIRECT), log in local and tests. */
export interface Mailer {
  send(mail: Mail): Promise<Result<null, "mail_failed">>;
}
