// Las reservas y bloqueos de ejemplo del panel (solo DATA_SOURCE=local) pasan por los mismos parsers sin problemas.
import { describe, expect, it } from "vitest";
import { HOJAS, parsearBloqueos, parsearReservas } from "@/adapters/sheets/parsers";
import { ejemplosPanel } from "./ejemplos";

describe("ejemplos del panel", () => {
  it("relativos a hoy y válidos para los parsers", () => {
    const e = ejemplosPanel([...HOJAS.Reservas], [...HOJAS.Bloqueos], new Date("2026-11-27T15:00:00Z"));
    const reservas = parsearReservas(e.Reservas);
    const bloqueos = parsearBloqueos(e.Bloqueos);
    expect(reservas.problemas).toEqual([]);
    expect(bloqueos.problemas).toEqual([]);
    expect(reservas.filas.filter((r) => r.fecha === "2026-11-27").length).toBeGreaterThan(4);
    expect(bloqueos.filas.map((b) => b.desde)).toContain("2026-11-30");
  });
});
