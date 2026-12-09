// Ajustes warnings (AD-4 and the signature dish): pure functions the forms show before saving.
import { describe, expect, it } from "vitest";
import { configWarnings, largestWebTable, tableWarnings } from "./schemas";

const t = (maxPartySize: number, active = true, web = true) => ({ active, web, maxPartySize });

describe("settings schemas · warnings", () => {
  it("largestWebTable: only active web tables count; none → 0", () => {
    expect(largestWebTable([t(2), t(8, false), t(6, true, false), t(4)])).toBe(4);
    expect(largestWebTable([t(8, false)])).toBe(0);
    expect(largestWebTable([])).toBe(0);
  });

  it("configWarnings: max_personas_reserva equal, larger or smaller than the largest web table", () => {
    const ctx = { largest: 4, hiddenDishes: [] };
    expect(configWarnings({ max_personas_reserva: 4 }, ctx)).toEqual([]);
    expect(configWarnings({ max_personas_reserva: "6" }, ctx)[0]).toContain("ninguna mesa tiene");
    expect(configWarnings({ max_personas_reserva: 2 }, ctx)[0]).toContain("no pueden reservar por la web");
    // No web table yet: nothing to compare with.
    expect(configWarnings({ max_personas_reserva: 2 }, { largest: 0, hiddenDishes: [] })).toEqual([]);
  });

  it("configWarnings: a hidden signature dish; none chosen or a visible one, no warning", () => {
    const ctx = { largest: 4, hiddenDishes: ["flan"] };
    expect(configWarnings({ plato_destacado: "flan" }, ctx)).toEqual(["Ese plato está oculto en la carta: la portada no lo muestra hasta que vuelva a verse."]);
    expect(configWarnings({ plato_destacado: "" }, ctx)).toEqual([]);
    expect(configWarnings({ plato_destacado: "locro" }, ctx)).toEqual([]);
  });

  it("tableWarnings: the edited table becoming the largest web table, or no longer counting", () => {
    const others = [t(2), t(4)];
    const table = { max_personas: 4, activo: true, web: true };
    expect(tableWarnings(table, others, 4)).toEqual([]);
    expect(tableWarnings({ ...table, max_personas: 6 }, others, 4)[0]).toContain("es para 6");
    // A table that's inactive or panel-only doesn't count.
    expect(tableWarnings({ ...table, max_personas: 6, activo: false }, others, 4)).toEqual([]);
    expect(tableWarnings({ ...table, max_personas: 6, web: false }, others, 4)).toEqual([]);
  });
});
