import { describe, expect, it } from "vitest";
import { weekday, isDate, chaltenDate, fractionToTime, chaltenTime, instant, dateRange, addDays } from "./dates";

describe("fechas de El Chaltén", () => {
  it("convierte instantes a fecha y hora locales (UTC−3)", () => {
    const t = new Date("2026-11-26T01:30:00Z");
    expect(chaltenDate(t)).toBe("2026-11-25");
    expect(chaltenTime(t)).toBe("22:30");
    expect(instant("2026-11-25", "22:30").toISOString()).toBe("2026-11-26T01:30:00.000Z");
  });
  it("días de la semana, rangos y validaciones", () => {
    expect(weekday("2026-11-30")).toBe(1);
    expect(weekday("2026-11-29")).toBe(7);
    expect(addDays("2026-12-31", 1)).toBe("2027-01-01");
    expect(dateRange("2026-11-29", "2026-12-01")).toEqual(["2026-11-29", "2026-11-30", "2026-12-01"]);
    expect(isDate("2026-02-29")).toBe(false);
    expect(fractionToTime(0.8125)).toBe("19:30");
    expect(fractionToTime(1)).toBeNull();
  });
});
