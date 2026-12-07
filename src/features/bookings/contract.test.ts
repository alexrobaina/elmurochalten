import { describe, expect, it } from "vitest";
import { BOOKING_ERROR_CODES, adjustAvailability, isPast, dayStatus, arrivalTimes, bookingWindow, type AvailabilitySlot, type Schedule } from "./contract";
import { DEFAULT_CONFIG } from "@/features/config/types";

const config = { ...DEFAULT_CONFIG };
// Miércoles 25/11/2026, 18:00 en El Chaltén (21:00 UTC).
const now = new Date("2026-11-25T21:00:00Z");
const h = (time: string, status: AvailabilitySlot["status"]): AvailabilitySlot => ({ time, status, shared: status === "shared" });

describe("ventana del widget", () => {
  it("de hoy + minutos_anticipacion_min a hoy + dias_reserva_max", () => {
    expect(bookingWindow(now, config)).toEqual({ from: "2026-11-25", to: "2026-12-25" });
  });

  it("si la anticipación pasa la medianoche, arranca mañana", () => {
    const late = new Date("2026-11-26T02:30:00Z"); // 23:30 en El Chaltén
    expect(bookingWindow(late, config).from).toBe("2026-11-26");
  });

  it("usa la hora de El Chaltén, no la UTC", () => {
    // 01:00 UTC del 26 son las 22:00 del 25 en El Chaltén.
    const v = bookingWindow(new Date("2026-11-26T01:00:00Z"), { ...config, minutos_anticipacion_min: 0 });
    expect(v.from).toBe("2026-11-25");
  });

  it("horas activas del día, ordenadas y sin repetir", () => {
    const schedules: Schedule[] = [
      { weekday: 1, time: "20:00", active: true },
      { weekday: 1, time: "18:00", active: true },
      { weekday: 1, time: "19:00", active: false },
      { weekday: 1, time: "18:00", active: true },
      { weekday: 2, time: "19:00", active: true },
    ];
    expect(arrivalTimes(schedules, 1)).toEqual(["18:00", "20:00"]);
  });

  it("una hora dentro de la anticipación ya pasó para la web", () => {
    // 18:00 + 120 min = 20:00
    expect(isPast("2026-11-25", "19:00", now, config)).toBe(true);
    expect(isPast("2026-11-25", "20:00", now, config)).toBe(false);
  });
});

describe("estado del día", () => {
  it("libre si alguna hora está libre; compartida si solo queda compartida", () => {
    expect(dayStatus([h("18:00", "full"), h("19:00", "free")])).toBe("free");
    expect(dayStatus([h("18:00", "shared"), h("19:00", "full")])).toBe("shared");
  });
  it("completo, cerrado y not_open", () => {
    expect(dayStatus([h("18:00", "full"), h("19:00", "blocked")])).toBe("full");
    expect(dayStatus([h("18:00", "blocked"), h("19:00", "blocked")])).toBe("closed");
    expect(dayStatus([h("18:00", "past"), h("19:00", "blocked")])).toBe("closed");
    expect(dayStatus([])).toBe("not_open");
  });
  it("con todas las horas pasadas, el día sale de la tira", () => {
    expect(dayStatus([h("18:00", "past"), h("19:00", "past")])).toBeNull();
  });
});

describe("ajustarVentana (reloj del navegador)", () => {
  const v = {
    largeGroup: false,
    days: [
      { date: "2026-11-24", status: "free" as const, times: [h("20:00", "free")] },
      { date: "2026-11-25", status: "free" as const, times: [h("18:00", "free"), h("19:00", "free"), h("20:00", "free")] },
      { date: "2026-11-26", status: "free" as const, times: [h("18:00", "free")] },
    ],
  };

  it("saca los días que ya pasaron y marca las horas dentro de la anticipación", () => {
    const r = adjustAvailability(v, now, config);
    expect(r.days.map((d) => d.date)).toEqual(["2026-11-25", "2026-11-26"]);
    expect(r.days[0].times.map((x) => x.status)).toEqual(["past", "past", "free"]);
    expect(r.days[0].status).toBe("free");
  });

  it("un día que se quedó sin horas reservables sale de la tira", () => {
    const late = new Date("2026-11-25T22:30:00Z"); // 19:30
    expect(adjustAvailability(v, late, config).days.map((d) => d.date)).toEqual(["2026-11-26"]);
  });
});

describe("códigos de error", () => {
  it("son los de AD-15", () => {
    expect(BOOKING_ERROR_CODES).toEqual(["no_availability", "shared_only", "outside_window", "large_group", "invalid_data", "busy_retry", "service_unavailable"]);
  });
});
