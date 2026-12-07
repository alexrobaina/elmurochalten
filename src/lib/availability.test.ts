// loadAvailability: null sin servicios; con servicios, la ventana de 1 a 4 con las fotos como URL (nunca la clave).
import { beforeEach, describe, expect, it, vi } from "vitest";
import { tablePhotoUrl } from "@/content/images";
import { SHARED } from "@/features/bookings/fixtures.test-utils";

vi.mock("next/cache", () => ({ cacheTag: () => {}, cacheLife: () => {} }));
const status = vi.hoisted(() => ({ bookingDeps: null as unknown }));
vi.mock("./container", async (original) => {
  const real = await original<typeof import("./container")>();
  return {
    getBookingDeps: async () => status.bookingDeps,
    getRepos: async () => {
      const repos = await real.getRepos();
      return {
        ...repos,
        bookings: {
          ...repos.bookings,
          async readSnapshot() {
            const r = await repos.bookings.readSnapshot();
            return r.ok ? { ok: true, data: { ...r.data, tables: [...r.data.tables, SHARED] } } : r;
          },
        },
      };
    },
  };
});

const { loadAvailability } = await import("./availability");

beforeEach(() => {
  status.bookingDeps = null;
});

describe("cargarVentana", () => {
  it("sin servicios de reserva: null (el widget ofrece WhatsApp)", async () => {
    expect(await loadAvailability()).toBeNull();
  });

  it("con servicios: de 1 a 4 personas y la foto de la mesa compartida como URL", async () => {
    status.bookingDeps = {};
    const v = await loadAvailability();
    expect(Object.keys(v ?? {})).toEqual(["1", "2", "3", "4"]);
    const day = v![1].days.find((d) => d.status === "compartida");
    expect(day?.photo).toBe(tablePhotoUrl("salon"));
    expect(day?.photo).toMatch(/^\/img\/salon-\d+\.webp$/);
    expect(JSON.stringify(v)).not.toContain('"salon"');
  });
});
