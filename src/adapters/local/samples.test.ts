// The panel's sample bookings and closures (DATA_SOURCE=local only) go through the same parsers without problems.
import { describe, expect, it } from "vitest";
import { SHEETS, parseClosures, parseBookings } from "@/adapters/sheets/parsers";
import { panelSamples } from "./samples";

describe("panel samples", () => {
  it("relative to today and valid for the parsers", () => {
    const e = panelSamples([...SHEETS.Reservas], [...SHEETS.Bloqueos], new Date("2026-11-27T15:00:00Z"));
    const bookings = parseBookings(e.Reservas);
    const closures = parseClosures(e.Bloqueos);
    expect(bookings.problems).toEqual([]);
    expect(closures.problems).toEqual([]);
    expect(bookings.rows.filter((r) => r.date === "2026-11-27").length).toBeGreaterThan(4);
    expect(closures.rows.map((b) => b.from)).toContain("2026-11-30");
  });
});
