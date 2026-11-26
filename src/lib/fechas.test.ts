import { describe, expect, it } from "vitest";
import { diaSemana, esFecha, fechaEnChalten, fraccionAHora, horaEnChalten, instante, rangoFechas, sumarDias } from "./fechas";

describe("fechas de El Chaltén", () => {
  it("convierte instantes a fecha y hora locales (UTC−3)", () => {
    const t = new Date("2026-11-26T01:30:00Z");
    expect(fechaEnChalten(t)).toBe("2026-11-25");
    expect(horaEnChalten(t)).toBe("22:30");
    expect(instante("2026-11-25", "22:30").toISOString()).toBe("2026-11-26T01:30:00.000Z");
  });
  it("días de la semana, rangos y validaciones", () => {
    expect(diaSemana("2026-11-30")).toBe(1);
    expect(diaSemana("2026-11-29")).toBe(7);
    expect(sumarDias("2026-12-31", 1)).toBe("2027-01-01");
    expect(rangoFechas("2026-11-29", "2026-12-01")).toEqual(["2026-11-29", "2026-11-30", "2026-12-01"]);
    expect(esFecha("2026-02-29")).toBe(false);
    expect(fraccionAHora(0.8125)).toBe("19:30");
    expect(fraccionAHora(1)).toBeNull();
  });
});
