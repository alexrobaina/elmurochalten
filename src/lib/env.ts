import { z } from "zod";

// Validated environment variables (AD-12). Only secrets and service ids go in env;
// data that changes goes in the Config tab (AD-16) and fixed data in src/content/site.ts.
const emptyToUndefined = (v: unknown) => (typeof v === "string" && v.trim() === "" ? undefined : v);
const text = z.preprocess(emptyToUndefined, z.string().optional());

const schema = z
  .object({
    DATA_SOURCE: z.preprocess(emptyToUndefined, z.enum(["local", "sheets"]).default("local")),
    GOOGLE_SHEET_ID: text,
    GOOGLE_SERVICE_ACCOUNT_EMAIL: z.preprocess(emptyToUndefined, z.email().optional()),
    GOOGLE_PRIVATE_KEY: text,
    VERCEL_ENV: z.preprocess(emptyToUndefined, z.enum(["production", "preview", "development"]).optional()),
    // Bookings (AD-3, AD-6, AD-12): lock in Upstash, emails with Resend, signing of cancellation links.
    UPSTASH_REDIS_REST_URL: z.preprocess(emptyToUndefined, z.url().optional()),
    UPSTASH_REDIS_REST_TOKEN: text,
    RESEND_API_KEY: text,
    /** Sender, for example "El Muro <reservas@domain>". */
    MAIL_FROM: text,
    /** In preview, every email goes here (Lenga), never to the customer. */
    MAIL_REDIRECT: z.preprocess(emptyToUndefined, z.email().optional()),
    RESERVAS_SECRET: z.preprocess(emptyToUndefined, z.string().min(32, "at least 32 characters").optional()),
    // Team panel (AD-8): own Google login with a signed cookie and an email allowlist.
    GOOGLE_OAUTH_CLIENT_ID: text,
    GOOGLE_OAUTH_CLIENT_SECRET: text,
    /** Signs the panel session cookie (HMAC-SHA256). */
    PANEL_SECRET: z.preprocess(emptyToUndefined, z.string().min(32, "at least 32 characters").optional()),
    /** Lenga emails with panel access, in addition to `panel_emails` from Config. Comma-separated. */
    PANEL_EMAILS_ADMIN: text,
    /**
     * Vercel Blob store for dish photos uploaded from the panel (AD-21). Optional: without it, text editing of the
     * menu works the same and photo upload is off. DATA_SOURCE=local doesn't use it (photos go to public/uploads-local/).
     */
    BLOB_READ_WRITE_TOKEN: text,
    /**
     * Claude API key (Lenga's account) for the panel's "Traducir lo que falta" (AD-21, part 3). Optional: without it the
     * button doesn't show and everything else works the same. "local-fake" with DATA_SOURCE=local on a development
     * machine: a fake translator that doesn't call the API.
     */
    ANTHROPIC_API_KEY: text,
    /** Panel development clock (DATA_SOURCE=local only): "HH:mm" today or an ISO instant. It runs from there. */
    PANEL_AHORA: text,
    /** DATA_SOURCE=local only: the sample Config's `idiomas` ("es,en,fr,de,pt,zh,ru,he"), read by src/adapters/local. */
    LOCAL_IDIOMAS: text,
    // Flags each host sets when building and serving. With none, it's a development machine.
    VERCEL: text,
    NETLIFY: text,
    CF_PAGES: text,
  })
  .superRefine((e, ctx) => {
    if (e.DATA_SOURCE === "sheets") {
      for (const key of ["GOOGLE_SHEET_ID", "GOOGLE_SERVICE_ACCOUNT_EMAIL", "GOOGLE_PRIVATE_KEY"] as const) {
        if (!e[key]) ctx.addIssue({ code: "custom", path: [key], message: "required with DATA_SOURCE=sheets" });
      }
    }
    if (e.DATA_SOURCE === "sheets") {
      for (const key of ["PANEL_SECRET", "GOOGLE_OAUTH_CLIENT_ID", "GOOGLE_OAUTH_CLIENT_SECRET"] as const) {
        if (!e[key]) ctx.addIssue({ code: "custom", path: [key], message: "required with DATA_SOURCE=sheets (panel, AD-8)" });
      }
    }
    // AD-1: production uses the real spreadsheet. Until its credentials exist, production may build with the
    // sample data (the site goes live), but online booking stays off: see missingForBookings.
  });

export type Env = z.infer<typeof schema>;

/** Environment for the lock prefix (AD-12): production and preview never share a lock. */
export const environment = (e: Env) => (e.DATA_SOURCE === "local" ? "local" : (e.VERCEL_ENV ?? "development"));

/**
 * Sample data on a development machine: DATA_SOURCE=local and no host (Vercel, Netlify, Cloudflare
 * Pages). Only then do the panel's simulated login, the PANEL_AHORA clock and the non-`Secure` cookie exist.
 */
export const isLocalDevMachine = (e: Env) => e.DATA_SOURCE === "local" && !e.VERCEL && !e.NETLIFY && !e.CF_PAGES;

/** Emails with panel access that come from the environment (Lenga), lowercased. */
export const adminEmails = (e: Env) => (e.PANEL_EMAILS_ADMIN ?? "").toLowerCase().split(/[\s,;]+/).filter(Boolean);

/**
 * What's missing to take bookings with the real spreadsheet. Without it the widget doesn't write and offers WhatsApp
 * (AD-18): better that than an in-memory lock that doesn't protect across instances or an email that never goes out.
 */
export function missingForBookings(e: Env): string[] {
  // Sample data in production: the in-memory lock and the log mailer would "confirm" bookings nobody sees.
  if (e.DATA_SOURCE === "local") return e.VERCEL_ENV === "production" ? ["DATA_SOURCE=sheets"] : [];
  const required = ["UPSTASH_REDIS_REST_URL", "UPSTASH_REDIS_REST_TOKEN", "RESEND_API_KEY", "MAIL_FROM", "RESERVAS_SECRET"] as const;
  const missing: string[] = required.filter((k) => !e[k]);
  if (e.VERCEL_ENV !== "production" && !e.MAIL_REDIRECT) missing.push("MAIL_REDIRECT");
  return missing;
}

export function readEnv(source: Record<string, string | undefined> = process.env): Env {
  const r = schema.safeParse(source);
  if (!r.success) {
    const detail = r.error.issues.map((i) => `${i.path.join(".")}: ${i.message}`).join("; ");
    throw new Error(`Invalid environment variables: ${detail}`);
  }
  return {
    ...r.data,
    // The private key is usually set with escaped line breaks.
    GOOGLE_PRIVATE_KEY: r.data.GOOGLE_PRIVATE_KEY?.replace(/\\n/g, "\n"),
  };
}

let cache: Env | undefined;
export function env(): Env {
  return (cache ??= readEnv());
}
