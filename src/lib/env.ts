import { z } from "zod";

// Variables de entorno validadas (AD-12). En env van solo secretos e ids de servicios;
// los datos que cambian van en la hoja Config (AD-16) y lo fijo en src/content/site.ts.
const vacioAIndefinido = (v: unknown) => (typeof v === "string" && v.trim() === "" ? undefined : v);
const texto = z.preprocess(vacioAIndefinido, z.string().optional());

const esquema = z
  .object({
    DATA_SOURCE: z.preprocess(vacioAIndefinido, z.enum(["local", "sheets"]).default("local")),
    GOOGLE_SHEET_ID: texto,
    GOOGLE_SERVICE_ACCOUNT_EMAIL: z.preprocess(vacioAIndefinido, z.email().optional()),
    GOOGLE_PRIVATE_KEY: texto,
    VERCEL_ENV: z.preprocess(vacioAIndefinido, z.enum(["production", "preview", "development"]).optional()),
    // Reservas (AD-3, AD-6, AD-12): candado en Upstash, mails con Resend, firma de los links de cancelación.
    UPSTASH_REDIS_REST_URL: z.preprocess(vacioAIndefinido, z.url().optional()),
    UPSTASH_REDIS_REST_TOKEN: texto,
    RESEND_API_KEY: texto,
    /** Remitente, por ejemplo "El Muro <reservas@dominio>". */
    MAIL_FROM: texto,
    /** En preview, todos los mails van acá (Lenga), nunca al cliente. */
    MAIL_REDIRECT: z.preprocess(vacioAIndefinido, z.email().optional()),
    RESERVAS_SECRET: z.preprocess(vacioAIndefinido, z.string().min(32, "al menos 32 caracteres").optional()),
    // Panel del equipo (AD-8): login de Google propio con cookie firmada y lista de mails.
    GOOGLE_OAUTH_CLIENT_ID: texto,
    GOOGLE_OAUTH_CLIENT_SECRET: texto,
    /** Firma la cookie de sesión del panel (HMAC-SHA256). */
    PANEL_SECRET: z.preprocess(vacioAIndefinido, z.string().min(32, "al menos 32 caracteres").optional()),
    /** Mails de Lenga con acceso al panel, además de `panel_emails` de Config. Separados por coma. */
    PANEL_EMAILS_ADMIN: texto,
    /** Reloj de desarrollo del panel (solo DATA_SOURCE=local): "HH:mm" de hoy o un instante ISO. Desde ahí corre. */
    PANEL_AHORA: texto,
    // Marcas que pone cada host al compilar y servir. Sin ninguna, es una máquina de desarrollo.
    VERCEL: texto,
    NETLIFY: texto,
    CF_PAGES: texto,
  })
  .superRefine((e, ctx) => {
    if (e.DATA_SOURCE === "sheets") {
      for (const clave of ["GOOGLE_SHEET_ID", "GOOGLE_SERVICE_ACCOUNT_EMAIL", "GOOGLE_PRIVATE_KEY"] as const) {
        if (!e[clave]) ctx.addIssue({ code: "custom", path: [clave], message: "obligatoria con DATA_SOURCE=sheets" });
      }
    }
    if (e.DATA_SOURCE === "sheets") {
      for (const clave of ["PANEL_SECRET", "GOOGLE_OAUTH_CLIENT_ID", "GOOGLE_OAUTH_CLIENT_SECRET"] as const) {
        if (!e[clave]) ctx.addIssue({ code: "custom", path: [clave], message: "obligatoria con DATA_SOURCE=sheets (panel, AD-8)" });
      }
    }
    // AD-1: producción usa siempre la planilla real.
    if (e.VERCEL_ENV === "production" && e.DATA_SOURCE !== "sheets") {
      ctx.addIssue({ code: "custom", path: ["DATA_SOURCE"], message: "producción usa siempre DATA_SOURCE=sheets" });
    }
  });

export type Env = z.infer<typeof esquema>;

/** Entorno para el prefijo del candado (AD-12): producción y preview nunca comparten candado. */
export const entorno = (e: Env) => (e.DATA_SOURCE === "local" ? "local" : (e.VERCEL_ENV ?? "development"));

/**
 * Datos de ejemplo en una máquina de desarrollo: DATA_SOURCE=local y ningún host (Vercel, Netlify, Cloudflare
 * Pages). Solo así existe el login simulado del panel, el reloj PANEL_AHORA y la cookie sin `Secure`.
 */
export const esLocalSinHost = (e: Env) => e.DATA_SOURCE === "local" && !e.VERCEL && !e.NETLIFY && !e.CF_PAGES;

/** Mails con acceso al panel que vienen del entorno (Lenga), en minúsculas. */
export const mailsAdmin = (e: Env) => (e.PANEL_EMAILS_ADMIN ?? "").toLowerCase().split(/[\s,;]+/).filter(Boolean);

/**
 * Lo que falta para tomar reservas con la planilla real. Sin esto el widget no escribe y ofrece WhatsApp
 * (AD-18): mejor eso que un candado en memoria que no protege entre instancias o un mail que nunca sale.
 */
export function faltanParaReservar(e: Env): string[] {
  if (e.DATA_SOURCE === "local") return [];
  const obligatorias = ["UPSTASH_REDIS_REST_URL", "UPSTASH_REDIS_REST_TOKEN", "RESEND_API_KEY", "MAIL_FROM", "RESERVAS_SECRET"] as const;
  const faltan: string[] = obligatorias.filter((k) => !e[k]);
  if (e.VERCEL_ENV !== "production" && !e.MAIL_REDIRECT) faltan.push("MAIL_REDIRECT");
  return faltan;
}

export function leerEnv(fuente: Record<string, string | undefined> = process.env): Env {
  const r = esquema.safeParse(fuente);
  if (!r.success) {
    const detalle = r.error.issues.map((i) => `${i.path.join(".")}: ${i.message}`).join("; ");
    throw new Error(`Variables de entorno inválidas: ${detalle}`);
  }
  return {
    ...r.data,
    // La clave privada suele cargarse con los saltos de línea escapados.
    GOOGLE_PRIVATE_KEY: r.data.GOOGLE_PRIVATE_KEY?.replace(/\\n/g, "\n"),
  };
}

let cache: Env | undefined;
export function env(): Env {
  return (cache ??= leerEnv());
}
