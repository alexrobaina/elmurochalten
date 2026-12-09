// Composition: the UI never imports an adapter directly, it gets them wired from here.
// DATA_SOURCE=local uses sample data, an in-memory lock and emails to the log; production uses the
// spreadsheet, Upstash and Resend (AD-1, AD-12). Production with sample data (credentials still missing)
// shows the site with online booking off.
import type { MenuRepo, MenuWriter } from "@/features/menu/port";
import type { TextsRepo, TextsWriter } from "@/features/texts/port";
import type { SettingsWriter } from "@/features/settings/port";
import type { ConfigRepo } from "@/features/config/port";
import type { SchedulesRepo, BookingsRepo } from "@/features/bookings/port";
import type { BookingDeps } from "@/features/bookings/service";
import type { LockDeps } from "@/features/bookings/lock";
import type { PhotoStore } from "@/features/photos/port";
import type { Translator } from "@/features/translate/port";
import { mailPhotoUrl } from "@/content/images";
import { environment, env, isLocalDevMachine, missingForBookings } from "./env";
import { log } from "./log";
import { SITE_URL } from "./site-url";

export type Repos = {
  menu: MenuRepo;
  menuWriter: MenuWriter;
  texts: TextsRepo;
  textsWriter: TextsWriter;
  /** Horarios, Mesas and Config from the panel's Ajustes (AD-21, part 3b), under the `reservas` lock. */
  settingsWriter: SettingsWriter;
  config: ConfigRepo;
  schedules: SchedulesRepo;
  bookings: BookingsRepo;
};

let repos: Promise<Repos> | undefined;

export function getRepos(): Promise<Repos> {
  return (repos ??= (async () => {
    const m = env().DATA_SOURCE === "sheets" ? await import("@/adapters/sheets") : await import("@/adapters/local");
    return {
      menu: m.menuRepo,
      menuWriter: m.menuWriter,
      texts: m.textsRepo,
      textsWriter: m.textsWriter,
      settingsWriter: m.settingsWriter,
      config: m.configRepo,
      schedules: m.schedulesRepo,
      bookings: m.bookingsRepo,
    };
  })());
}

let lockDeps: Promise<LockDeps | null> | undefined;

/**
 * The lock alone, without mail or booking configuration: the menu, texts and settings editors use it (AD-21).
 * DATA_SOURCE=local uses the process's in-memory lock (the same one bookings use); sheets needs Upstash. null: Upstash
 * is missing.
 */
export function getLock(): Promise<LockDeps | null> {
  return (lockDeps ??= (async () => {
    const e = env();
    if (e.DATA_SOURCE === "local") {
      const { memoryLock } = await import("@/adapters/lock/memory");
      // A single lock per process, even if Next loads this module more than once.
      const g = globalThis as typeof globalThis & { __elMuroLock?: ReturnType<typeof memoryLock> };
      return { lock: (g.__elMuroLock ??= memoryLock()), environment: environment(e) };
    }
    if (!e.UPSTASH_REDIS_REST_URL || !e.UPSTASH_REDIS_REST_TOKEN) {
      log({ event: "lock_not_configured" });
      return null;
    }
    const { upstashLock } = await import("@/adapters/lock/upstash");
    return { lock: upstashLock(e.UPSTASH_REDIS_REST_URL, e.UPSTASH_REDIS_REST_TOKEN), environment: environment(e) };
  })());
}

let photoStore: Promise<PhotoStore | null> | undefined;

/**
 * Where uploaded dish photos go (AD-21): DATA_SOURCE=local writes them to public/uploads-local/; sheets uses Vercel
 * Blob. null: BLOB_READ_WRITE_TOKEN is missing (text editing still works, photo upload is off).
 */
export function getPhotoStore(): Promise<PhotoStore | null> {
  return (photoStore ??= (async () => {
    const e = env();
    if (e.DATA_SOURCE === "local") return (await import("@/adapters/photos/local")).localPhotoStore();
    if (!e.BLOB_READ_WRITE_TOKEN) return null;
    return (await import("@/adapters/photos/blob")).blobPhotoStore(e.BLOB_READ_WRITE_TOKEN);
  })());
}

let translator: Promise<Translator | null> | undefined;

/**
 * The panel's automatic translation (AD-21, part 3): Claude with Lenga's ANTHROPIC_API_KEY. null without the key (the
 * "Traducir lo que falta" button doesn't show). ANTHROPIC_API_KEY=local-fake on a development machine with
 * DATA_SOURCE=local: a fake translator that never calls the API.
 */
export function getTranslator(): Promise<Translator | null> {
  return (translator ??= (async () => {
    const e = env();
    if (!e.ANTHROPIC_API_KEY) return null;
    const fake = await import("@/adapters/translate/fake");
    if (e.ANTHROPIC_API_KEY === fake.FAKE_KEY) {
      if (isLocalDevMachine(e)) return fake.fakeTranslator();
      // The development key on a host: no button rather than one that fails on every tap.
      log({ event: "translate_fake_key_outside_dev" });
      return null;
    }
    return (await import("@/adapters/translate/claude")).claudeTranslator(e.ANTHROPIC_API_KEY);
  })().catch((error) => {
    // Not cached: the next request tries again.
    log({ event: "translate_init_failed", error });
    translator = undefined;
    return null;
  }));
}

/** Secret for DATA_SOURCE=local only: development cancellation links don't work anywhere else. */
const LOCAL_SECRET = "local-development-only-never-use-in-production";

let bookingDeps: Promise<BookingDeps | null> | undefined;

/** Booking service dependencies. null: configuration is missing and the widget offers WhatsApp (AD-18). */
export function getBookingDeps(): Promise<BookingDeps | null> {
  return (bookingDeps ??= (async () => {
    const e = env();
    const missing = missingForBookings(e);
    if (missing.length) {
      log({ event: "bookings_not_configured", missing });
      return null;
    }
    const [{ bookings }, lock] = await Promise.all([getRepos(), getLock()]);
    if (!lock) return null;
    const base = { repo: bookings, ...lock, base: SITE_URL, mailPhotoUrl };
    if (e.DATA_SOURCE === "local") {
      const { mailerLog } = await import("@/adapters/mail/log");
      return { ...base, mailer: mailerLog(), secret: e.RESERVAS_SECRET ?? LOCAL_SECRET };
    }
    const { mailerResend } = await import("@/adapters/mail/resend");
    return {
      ...base,
      mailer: mailerResend({ apiKey: e.RESEND_API_KEY!, from: e.MAIL_FROM!, redirectTo: e.VERCEL_ENV === "production" ? undefined : e.MAIL_REDIRECT }),
      secret: e.RESERVAS_SECRET!,
    };
  })());
}
