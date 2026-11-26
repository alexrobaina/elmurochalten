// Adaptador de Sheets sin datos (build sin planilla ni caché): los puertos responden servicio_no_disponible.
import { describe, expect, it, vi } from "vitest";

vi.mock("./lectura", () => ({ leerHojasPublicas: async () => null }));

const { cartaRepo, configRepo, horariosRepo } = await import("./index");

describe("adaptador de Sheets sin datos", () => {
  it.each([
    ["carta", () => cartaRepo.leerCarta()],
    ["config", () => configRepo.leerConfig()],
    ["horarios", () => horariosRepo.leerHorarios()],
  ])("%s → servicio_no_disponible", async (_, leer) => {
    expect(await leer()).toEqual({ ok: false, error: "servicio_no_disponible" });
  });
});
