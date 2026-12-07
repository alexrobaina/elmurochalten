// Matriz "Sheets caído": sin planilla y sin caché previa, la página sale sin carta y el widget ofrece WhatsApp.
import { describe, expect, it, vi } from "vitest";
import { CONFIG_POR_DEFECTO } from "@/features/config/types";
import { falla } from "@/lib/result";

vi.mock("./container", () => {
  const noDisponible = async () => falla("servicio_no_disponible" as const);
  return {
    getRepos: async () => ({ carta: { leerCarta: noDisponible }, config: { leerConfig: noDisponible }, horarios: { leerHorarios: noDisponible } }),
  };
});

vi.mock("./availability", () => ({ cargarVentana: async () => null }));

const { cargarSitio } = await import("./site-data");

describe("cargarSitio con la planilla caída", () => {
  it("carta null, sin plato destacado, Config por defecto y reservas no disponibles", async () => {
    expect(await cargarSitio("fr")).toEqual({
      carta: null,
      destacado: null,
      config: CONFIG_POR_DEFECTO,
      ventana: null,
      reservasDisponibles: false,
    });
  });
});
