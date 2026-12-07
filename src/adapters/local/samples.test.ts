// Las reservas y bloqueos de ejemplo del panel (solo DATA_SOURCE=local) pasan por los mismos parsers sin problemas.
import { describe, expect, it } from "vitest";
import { SHEETS, parseClosures, parseBookings } from "@/adapters/sheets/parsers";
import { panelSamples } from "./samples";

describe("ejemplos del panel", () => {
  it("relativos a hoy y válidos para los parsers", () => {
    const e = panelSamples([...SHEETS.Reservas], [...SHEETS.Bloqueos], new Date("2026-11-27T15:00:00Z"));
    const bookings = parseBookings(e.Reservas);
    const closures = parseClosures(e.Bloqueos);
    expect(bookings.problems).toEqual([]);
    expect(closures.problems).toEqual([]);
    expect(bookings.rows.filter((r) => r.date === "2026-11-27").length).toBeGreaterThan(4);
    expect(closures.rows.map((b) => b.from)).toContain("2026-11-30");
  });
});
