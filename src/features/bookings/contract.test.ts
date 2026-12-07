import { describe, expect, it } from "vitest";
import { BOOKING_ERROR_CODES, adjustAvailability, isPast, dayStatus, arrivalTimes, bookingWindow, type AvailabilitySlot, type Schedule } from "./contract";
import { DEFAULT_CONFIG } from "@/features/config/types";

const config = { ...DEFAULT_CONFIG };
// Miércoles 25/11/2026, 18:00 en El Chaltén (21:00 UTC).
const now = new Date("2026-11-25T21:00:00Z");
const h = (time: string, status: AvailabilitySlot["status"]): AvailabilitySlot => ({ time, status, shared: status === "compartida" });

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
    expect(dayStatus([h("18:00", "completo"), h("19:00", "libre")])).toBe("libre");
    expect(dayStatus([h("18:00", "compartida"), h("19:00", "completo")])).toBe("compartida");
  });
  it("completo, cerrado y no_abre", () => {
    expect(dayStatus([h("18:00", "completo"), h("19:00", "bloqueada")])).toBe("completo");
    expect(dayStatus([h("18:00", "bloqueada"), h("19:00", "bloqueada")])).toBe("cerrado");
    expect(dayStatus([h("18:00", "pasada"), h("19:00", "bloqueada")])).toBe("cerrado");
    expect(dayStatus([])).toBe("no_abre");
  });
  it("con todas las horas pasadas, el día sale de la tira", () => {
    expect(dayStatus([h("18:00", "pasada"), h("19:00", "pasada")])).toBeNull();
  });
});

describe("ajustarVentana (reloj del navegador)", () => {
  const v = {
    largeGroup: false,
    days: [
      { date: "2026-11-24", status: "libre" as const, times: [h("20:00", "libre")] },
      { date: "2026-11-25", status: "libre" as const, times: [h("18:00", "libre"), h("19:00", "libre"), h("20:00", "libre")] },
      { date: "2026-11-26", status: "libre" as const, times: [h("18:00", "libre")] },
    ],
  };

  it("saca los días que ya pasaron y marca las horas dentro de la anticipación", () => {
    const r = adjustAvailability(v, now, config);
    expect(r.days.map((d) => d.date)).toEqual(["2026-11-25", "2026-11-26"]);
    expect(r.days[0].times.map((x) => x.status)).toEqual(["pasada", "pasada", "libre"]);
    expect(r.days[0].status).toBe("libre");
  });

  it("un día que se quedó sin horas reservables sale de la tira", () => {
    const late = new Date("2026-11-25T22:30:00Z"); // 19:30
    expect(adjustAvailability(v, late, config).days.map((d) => d.date)).toEqual(["2026-11-26"]);
  });
});

describe("códigos de error", () => {
  it("son los de AD-15", () => {
    expect(BOOKING_ERROR_CODES).toEqual(["sin_cupo", "solo_compartida", "fuera_de_ventana", "grupo_grande", "datos_invalidos", "ocupado_reintentar", "servicio_no_disponible"]);
  });
});
