// notifyAndRecord (AD-6, AD-14): si el mail falla, escribe `aviso_error` con su propia lectura bajo el candado.
// En Sheets la fila se ubica con la lectura de la misma operación: sin esa lectura, la escritura no tiene dónde ir.
import { beforeEach, describe, expect, it } from "vitest";
import { resetLocal, bookingsRepo } from "@/adapters/local";
import { memoryLock } from "@/adapters/lock/memory";
import type { Mailer } from "@/features/notices/port";
import { fail } from "@/lib/result";
import { notifyAndRecord, type BookingDeps } from "./lock";
import { CONFIG, booking } from "./fixtures.test-utils";
import { createPanelBooking } from "./panel";
import type { BookingsRepo } from "./port";

/** Un repo como el de Sheets: cada escritura exige una lectura bajo el candado después de la escritura anterior. */
function repoRequiringRead() {
  let read = false;
  const writes: string[] = [];
  const repo: BookingsRepo = {
    ...bookingsRepo,
    async readForWrite() {
      read = true;
      return bookingsRepo.readForWrite();
    },
    async addBooking(r) {
      if (!read) return fail("servicio_no_disponible");
      read = false;
      writes.push("agregar");
      return bookingsRepo.addBooking(r);
    },
    async updateBooking(id, c) {
      if (!read) return fail("servicio_no_disponible");
      read = false;
      writes.push("actualizar");
      return bookingsRepo.updateBooking(id, c);
    },
  };
  return { repo, writes };
}

const failingMailer: Mailer = { send: async () => fail("mail_fallido") };

function deps(repo: BookingsRepo): BookingDeps {
  return {
    repo,
    lock: memoryLock(),
    mailer: failingMailer,
    environment: "test",
    secret: "s".repeat(40),
    base: "https://elmuro.test",
    mailPhotoUrl: () => undefined,
    now: () => new Date("2026-11-27T21:16:00Z"),
    lockWaitMs: 100,
  };
}

beforeEach(() => resetLocal());

describe("avisarYRegistrar", () => {
  it("con el mail caído, lee bajo el candado y después escribe aviso_error", async () => {
    const { repo, writes } = repoRequiringRead();
    const r = await createPanelBooking(
      { requestId: "01JDQ8Z6V3X9K2M4N5P6Q7R8S9", date: "2026-11-28", time: "19:00", partySize: 2, name: "Smith", phone: "+447911123456", email: "s@example.com", locale: "en" },
      deps(repo),
    );
    expect(r).toMatchObject({ ok: true, data: { mailSent: false } });
    expect(writes).toEqual(["agregar", "actualizar"]);
    const l = await bookingsRepo.readForWrite();
    expect(l.ok && l.data.bookings[0].noticeError).toBe("confirmacion");
  });

  it("si la reserva ya no está en la lectura, no escribe", async () => {
    const { repo, writes } = repoRequiringRead();
    const ghost = booking({ id: "NOESTA" });
    expect(await notifyAndRecord(deps(repo), "confirmacion", ghost, { shared: false }, CONFIG)).toBe(false);
    expect(writes).toEqual([]);
  });
});
