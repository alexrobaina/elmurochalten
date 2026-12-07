import { z } from "zod";

// Variables de entorno validadas (AD-12). En env van solo secretos e ids de servicios;
// los datos que cambian van en la hoja Config (AD-16) y lo fijo en src/content/site.ts.
const emptyToUndefined = (v: unknown) => (typeof v === "string" && v.trim() === "" ? undefined : v);
const text = z.preprocess(emptyToUndefined, z.string().optional());

const schema = z
  .object({
    DATA_SOURCE: z.preprocess(emptyToUndefined, z.enum(["local", "sheets"]).default("local")),
    GOOGLE_SHEET_ID: text,
    GOOGLE_SERVICE_ACCOUNT_EMAIL: z.preprocess(emptyToUndefined, z.email().optional()),
    GOOGLE_PRIVATE_KEY: text,
    VERCEL_ENV: z.preprocess(emptyToUndefined, z.enum(["production", "preview", "development"]).optional()),
    // Reservas (AD-3, AD-6, AD-12): candado en Upstash, mails con Resend, firma de los links de cancelación.
    UPSTASH_REDIS_REST_URL: z.preprocess(emptyToUndefined, z.url().optional()),
    UPSTASH_REDIS_REST_TOKEN: text,
    RESEND_API_KEY: text,
    /** Remitente, por ejemplo "El Muro <reservas@dominio>". */
    MAIL_FROM: text,
    /** En preview, todos los mails van acá (Lenga), nunca al cliente. */
    MAIL_REDIRECT: z.preprocess(emptyToUndefined, z.email().optional()),
    RESERVAS_SECRET: z.preprocess(emptyToUndefined, z.string().min(32, "al menos 32 caracteres").optional()),
    // Panel del equipo (AD-8): login de Google propio con cookie firmada y lista de mails.
    GOOGLE_OAUTH_CLIENT_ID: text,
    GOOGLE_OAUTH_CLIENT_SECRET: text,
    /** Firma la cookie de sesión del panel (HMAC-SHA256). */
    PANEL_SECRET: z.preprocess(emptyToUndefined, z.string().min(32, "al menos 32 caracteres").optional()),
    /** Mails de Lenga con acceso al panel, además de `panel_emails` de Config. Separados por coma. */
    PANEL_EMAILS_ADMIN: text,
    /** Reloj de desarrollo del panel (solo DATA_SOURCE=local): "HH:mm" de hoy o un instante ISO. Desde ahí corre. */
    PANEL_AHORA: text,
    // Marcas que pone cada host al compilar y servir. Sin ninguna, es una máquina de desarrollo.
    VERCEL: text,
    NETLIFY: text,
    CF_PAGES: text,
  })
  .superRefine((e, ctx) => {
    if (e.DATA_SOURCE === "sheets") {
      for (const key of ["GOOGLE_SHEET_ID", "GOOGLE_SERVICE_ACCOUNT_EMAIL", "GOOGLE_PRIVATE_KEY"] as const) {
        if (!e[key]) ctx.addIssue({ code: "custom", path: [key], message: "obligatoria con DATA_SOURCE=sheets" });
      }
    }
    if (e.DATA_SOURCE === "sheets") {
      for (const key of ["PANEL_SECRET", "GOOGLE_OAUTH_CLIENT_ID", "GOOGLE_OAUTH_CLIENT_SECRET"] as const) {
        if (!e[key]) ctx.addIssue({ code: "custom", path: [key], message: "obligatoria con DATA_SOURCE=sheets (panel, AD-8)" });
      }
    }
    // AD-1: producción usa siempre la planilla real.
    if (e.VERCEL_ENV === "production" && e.DATA_SOURCE !== "sheets") {
      ctx.addIssue({ code: "custom", path: ["DATA_SOURCE"], message: "producción usa siempre DATA_SOURCE=sheets" });
    }
  });

export type Env = z.infer<typeof schema>;

/** Entorno para el prefijo del candado (AD-12): producción y preview nunca comparten candado. */
export const environment = (e: Env) => (e.DATA_SOURCE === "local" ? "local" : (e.VERCEL_ENV ?? "development"));

/**
 * Datos de ejemplo en una máquina de desarrollo: DATA_SOURCE=local y ningún host (Vercel, Netlify, Cloudflare
 * Pages). Solo así existe el login simulado del panel, el reloj PANEL_AHORA y la cookie sin `Secure`.
 */
export const isLocalDevMachine = (e: Env) => e.DATA_SOURCE === "local" && !e.VERCEL && !e.NETLIFY && !e.CF_PAGES;

/** Mails con acceso al panel que vienen del entorno (Lenga), en minúsculas. */
export const adminEmails = (e: Env) => (e.PANEL_EMAILS_ADMIN ?? "").toLowerCase().split(/[\s,;]+/).filter(Boolean);

/**
 * Lo que falta para tomar reservas con la planilla real. Sin esto el widget no escribe y ofrece WhatsApp
 * (AD-18): mejor eso que un candado en memoria que no protege entre instancias o un mail que nunca sale.
 */
export function missingForBookings(e: Env): string[] {
  if (e.DATA_SOURCE === "local") return [];
  const required = ["UPSTASH_REDIS_REST_URL", "UPSTASH_REDIS_REST_TOKEN", "RESEND_API_KEY", "MAIL_FROM", "RESERVAS_SECRET"] as const;
  const missing: string[] = required.filter((k) => !e[k]);
  if (e.VERCEL_ENV !== "production" && !e.MAIL_REDIRECT) missing.push("MAIL_REDIRECT");
  return missing;
}

export function readEnv(source: Record<string, string | undefined> = process.env): Env {
  const r = schema.safeParse(source);
  if (!r.success) {
    const detail = r.error.issues.map((i) => `${i.path.join(".")}: ${i.message}`).join("; ");
    throw new Error(`Variables de entorno inválidas: ${detail}`);
  }
  return {
    ...r.data,
    // La clave privada suele cargarse con los saltos de línea escapados.
    GOOGLE_PRIVATE_KEY: r.data.GOOGLE_PRIVATE_KEY?.replace(/\\n/g, "\n"),
  };
}

let cache: Env | undefined;
export function env(): Env {
  return (cache ??= readEnv());
}
