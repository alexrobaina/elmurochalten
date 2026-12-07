// notifyAndRecord (AD-6, AD-14): if the mail fails, it writes `aviso_error` with its own read under the lock.
// In Sheets the row is located with the same operation's read: without that read, the write has nowhere to go.
import { beforeEach, describe, expect, it } from "vitest";
import { resetLocal, bookingsRepo } from "@/adapters/local";
import { memoryLock } from "@/adapters/lock/memory";
import type { Mailer } from "@/features/notices/port";
import { fail } from "@/lib/result";
import { notifyAndRecord, type BookingDeps } from "./lock";
import { CONFIG, booking } from "./fixtures.test-utils";
import { createPanelBooking } from "./panel";
import type { BookingsRepo } from "./port";

/** A repo like the Sheets one: each write requires a read under the lock after the previous write. */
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
      if (!read) return fail("service_unavailable");
      read = false;
      writes.push("add");
      return bookingsRepo.addBooking(r);
    },
    async updateBooking(id, c) {
      if (!read) return fail("service_unavailable");
      read = false;
      writes.push("update");
      return bookingsRepo.updateBooking(id, c);
    },
  };
  return { repo, writes };
}

const failingMailer: Mailer = { send: async () => fail("mail_failed") };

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

describe("notifyAndRecord", () => {
  it("with mail down, reads under the lock and then writes aviso_error", async () => {
    const { repo, writes } = repoRequiringRead();
    const r = await createPanelBooking(
      { requestId: "01JDQ8Z6V3X9K2M4N5P6Q7R8S9", date: "2026-11-28", time: "19:00", partySize: 2, name: "Smith", phone: "+447911123456", email: "s@example.com", locale: "en" },
      deps(repo),
    );
    expect(r).toMatchObject({ ok: true, data: { mailSent: false } });
    expect(writes).toEqual(["add", "update"]);
    const l = await bookingsRepo.readForWrite();
    expect(l.ok && l.data.bookings[0].noticeError).toBe("confirmacion");
  });

  it("if the booking is no longer in the read, does not write", async () => {
    const { repo, writes } = repoRequiringRead();
    const ghost = booking({ id: "MISSING" });
    expect(await notifyAndRecord(deps(repo), "confirmacion", ghost, { shared: false }, CONFIG)).toBe(false);
    expect(writes).toEqual([]);
  });
});
