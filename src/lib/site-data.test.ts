// Matriz "Sheets caído": sin planilla y sin caché previa, la página sale sin carta y el widget ofrece WhatsApp.
import { describe, expect, it, vi } from "vitest";
import { DEFAULT_CONFIG } from "@/features/config/types";
import { fail } from "@/lib/result";

vi.mock("./container", () => {
  const unavailable = async () => fail("servicio_no_disponible" as const);
  return {
    getRepos: async () => ({ menu: { readMenu: unavailable }, config: { readConfig: unavailable }, schedules: { readSchedules: unavailable } }),
  };
});

vi.mock("./availability", () => ({ loadAvailability: async () => null }));

const { loadSite } = await import("./site-data");

describe("cargarSitio con la planilla caída", () => {
  it("carta null, sin plato destacado, Config por defecto y reservas no disponibles", async () => {
    expect(await loadSite("fr")).toEqual({
      menu: null,
      featured: null,
      config: DEFAULT_CONFIG,
      availability: null,
      bookingsEnabled: false,
    });
  });
});
