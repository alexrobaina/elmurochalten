// cargarVentana: null sin servicios; con servicios, la ventana de 1 a 4 con las fotos como URL (nunca la clave).
import { beforeEach, describe, expect, it, vi } from "vitest";
import { urlFotoMesa } from "@/content/images";
import { COMPARTIDA } from "@/features/bookings/fixtures.test-utils";

vi.mock("next/cache", () => ({ cacheTag: () => {}, cacheLife: () => {} }));
const estado = vi.hoisted(() => ({ servicios: null as unknown }));
vi.mock("./container", async (original) => {
  const real = await original<typeof import("./container")>();
  return {
    getServiciosReserva: async () => estado.servicios,
    getRepos: async () => {
      const repos = await real.getRepos();
      return {
        ...repos,
        reservas: {
          ...repos.reservas,
          async leerSnapshot() {
            const r = await repos.reservas.leerSnapshot();
            return r.ok ? { ok: true, data: { ...r.data, mesas: [...r.data.mesas, COMPARTIDA] } } : r;
          },
        },
      };
    },
  };
});

const { cargarVentana } = await import("./availability");

beforeEach(() => {
  estado.servicios = null;
});

describe("cargarVentana", () => {
  it("sin servicios de reserva: null (el widget ofrece WhatsApp)", async () => {
    expect(await cargarVentana()).toBeNull();
  });

  it("con servicios: de 1 a 4 personas y la foto de la mesa compartida como URL", async () => {
    estado.servicios = {};
    const v = await cargarVentana();
    expect(Object.keys(v ?? {})).toEqual(["1", "2", "3", "4"]);
    const dia = v![1].dias.find((d) => d.estado === "compartida");
    expect(dia?.foto).toBe(urlFotoMesa("salon"));
    expect(dia?.foto).toMatch(/^\/img\/salon-\d+\.webp$/);
    expect(JSON.stringify(v)).not.toContain('"salon"');
  });
});
