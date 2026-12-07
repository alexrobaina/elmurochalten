// Composition: the UI never imports an adapter directly, it gets them wired from here.
// DATA_SOURCE=local uses sample data, an in-memory lock and emails to the log; production uses the
// spreadsheet, Upstash and Resend (AD-1, AD-12). Production with sample data (credentials still missing)
// shows the site with online booking off.
import type { MenuRepo } from "@/features/menu/port";
import type { ConfigRepo } from "@/features/config/port";
import type { SchedulesRepo, BookingsRepo } from "@/features/bookings/port";
import type { BookingDeps } from "@/features/bookings/service";
import { mailPhotoUrl } from "@/content/images";
import { environment, env, missingForBookings } from "./env";
import { log } from "./log";
import { SITE_URL } from "./site-url";

export type Repos = { menu: MenuRepo; config: ConfigRepo; schedules: SchedulesRepo; bookings: BookingsRepo };

let repos: Promise<Repos> | undefined;

export function getRepos(): Promise<Repos> {
  return (repos ??= (async () => {
    const m = env().DATA_SOURCE === "sheets" ? await import("@/adapters/sheets") : await import("@/adapters/local");
    return { menu: m.menuRepo, config: m.configRepo, schedules: m.schedulesRepo, bookings: m.bookingsRepo };
  })());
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
    const { bookings } = await getRepos();
    const base = { repo: bookings, environment: environment(e), base: SITE_URL, mailPhotoUrl };
    if (e.DATA_SOURCE === "local") {
      const [{ memoryLock }, { mailerLog }] = await Promise.all([import("@/adapters/lock/memory"), import("@/adapters/mail/log")]);
      // A single lock per process, even if Next loads this module more than once.
      const g = globalThis as typeof globalThis & { __elMuroLock?: ReturnType<typeof memoryLock> };
      return { ...base, lock: (g.__elMuroLock ??= memoryLock()), mailer: mailerLog(), secret: e.RESERVAS_SECRET ?? LOCAL_SECRET };
    }
    const [{ upstashLock }, { mailerResend }] = await Promise.all([import("@/adapters/lock/upstash"), import("@/adapters/mail/resend")]);
    return {
      ...base,
      lock: upstashLock(e.UPSTASH_REDIS_REST_URL!, e.UPSTASH_REDIS_REST_TOKEN!),
      mailer: mailerResend({ apiKey: e.RESEND_API_KEY!, from: e.MAIL_FROM!, redirectTo: e.VERCEL_ENV === "production" ? undefined : e.MAIL_REDIRECT }),
      secret: e.RESERVAS_SECRET!,
    };
  })());
}
