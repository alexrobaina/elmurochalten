import { describe, expect, it } from "vitest";
import { BOOKING_ERROR_CODES, adjustAvailability, isPast, dayStatus, arrivalTimes, bookingWindow, type AvailabilitySlot, type Schedule } from "./contract";
import { DEFAULT_CONFIG } from "@/features/config/types";

const config = { ...DEFAULT_CONFIG };
// Wednesday 25/11/2026, 18:00 in El Chaltén (21:00 UTC).
const now = new Date("2026-11-25T21:00:00Z");
const h = (time: string, status: AvailabilitySlot["status"]): AvailabilitySlot => ({ time, status, shared: status === "shared" });

describe("widget booking window", () => {
  it("from today + minutos_anticipacion_min to today + dias_reserva_max", () => {
    expect(bookingWindow(now, config)).toEqual({ from: "2026-11-25", to: "2026-12-25" });
  });

  it("if the lead time crosses midnight, starts tomorrow", () => {
    const late = new Date("2026-11-26T02:30:00Z"); // 23:30 in El Chaltén
    expect(bookingWindow(late, config).from).toBe("2026-11-26");
  });

  it("uses El Chaltén time, not UTC", () => {
    // 01:00 UTC on the 26th is 22:00 on the 25th in El Chaltén.
    const v = bookingWindow(new Date("2026-11-26T01:00:00Z"), { ...config, minutos_anticipacion_min: 0 });
    expect(v.from).toBe("2026-11-25");
  });

  it("active times of the day, sorted and deduplicated", () => {
    const schedules: Schedule[] = [
      { weekday: 1, time: "20:00", active: true },
      { weekday: 1, time: "18:00", active: true },
      { weekday: 1, time: "19:00", active: false },
      { weekday: 1, time: "18:00", active: true },
      { weekday: 2, time: "19:00", active: true },
    ];
    expect(arrivalTimes(schedules, 1)).toEqual(["18:00", "20:00"]);
  });

  it("a time within the lead time is already past for the web", () => {
    // 18:00 + 120 min = 20:00
    expect(isPast("2026-11-25", "19:00", now, config)).toBe(true);
    expect(isPast("2026-11-25", "20:00", now, config)).toBe(false);
  });
});

describe("day status", () => {
  it("free if any time is free; shared if only shared is left", () => {
    expect(dayStatus([h("18:00", "full"), h("19:00", "free")])).toBe("free");
    expect(dayStatus([h("18:00", "shared"), h("19:00", "full")])).toBe("shared");
  });
  it("full, closed and not_open", () => {
    expect(dayStatus([h("18:00", "full"), h("19:00", "blocked")])).toBe("full");
    expect(dayStatus([h("18:00", "blocked"), h("19:00", "blocked")])).toBe("closed");
    expect(dayStatus([h("18:00", "past"), h("19:00", "blocked")])).toBe("closed");
    expect(dayStatus([])).toBe("not_open");
  });
  it("with every time past, the day leaves the strip", () => {
    expect(dayStatus([h("18:00", "past"), h("19:00", "past")])).toBeNull();
  });
});

describe("adjustAvailability (browser clock)", () => {
  const v = {
    largeGroup: false,
    days: [
      { date: "2026-11-24", status: "free" as const, times: [h("20:00", "free")] },
      { date: "2026-11-25", status: "free" as const, times: [h("18:00", "free"), h("19:00", "free"), h("20:00", "free")] },
      { date: "2026-11-26", status: "free" as const, times: [h("18:00", "free")] },
    ],
  };

  it("drops past days and marks times within the lead time", () => {
    const r = adjustAvailability(v, now, config);
    expect(r.days.map((d) => d.date)).toEqual(["2026-11-25", "2026-11-26"]);
    expect(r.days[0].times.map((x) => x.status)).toEqual(["past", "past", "free"]);
    expect(r.days[0].status).toBe("free");
  });

  it("a day left with no bookable times leaves the strip", () => {
    const late = new Date("2026-11-25T22:30:00Z"); // 19:30
    expect(adjustAvailability(v, late, config).days.map((d) => d.date)).toEqual(["2026-11-26"]);
  });
});

describe("error codes", () => {
  it("are the ones from AD-15", () => {
    expect(BOOKING_ERROR_CODES).toEqual(["no_availability", "shared_only", "outside_window", "large_group", "invalid_data", "busy_retry", "service_unavailable"]);
  });
});
