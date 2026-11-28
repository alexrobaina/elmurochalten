import type { Idioma } from "@/lib/i18n";
import type { Resultado } from "@/lib/resultado";

/** Un mail al cliente (AD-6). Remitente "El Muro"; `responderA` es `mail_restaurante`. */
export type Mail = { para: string; responderA?: string; asunto: string; html: string; texto: string; idioma: Idioma };

/** Canal mail: Resend en producción y preview (a MAIL_REDIRECT), log en local y tests. */
export interface Mailer {
  enviar(mail: Mail): Promise<Resultado<null, "mail_fallido">>;
}
