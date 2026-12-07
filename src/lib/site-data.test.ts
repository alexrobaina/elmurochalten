// "Sheets down" matrix: with no spreadsheet and no previous cache, the page renders without the menu and the widget offers WhatsApp.
import { describe, expect, it, vi } from "vitest";
import { DEFAULT_CONFIG } from "@/features/config/types";
import { fail } from "@/lib/result";

vi.mock("./container", () => {
  const unavailable = async () => fail("service_unavailable" as const);
  return {
    getRepos: async () => ({ menu: { readMenu: unavailable }, config: { readConfig: unavailable }, schedules: { readSchedules: unavailable } }),
  };
});

vi.mock("./availability", () => ({ loadAvailability: async () => null }));

const { loadSite } = await import("./site-data");

describe("loadSite with the spreadsheet down", () => {
  it("null menu, no featured dish, default Config and bookings unavailable", async () => {
    expect(await loadSite("fr")).toEqual({
      menu: null,
      featured: null,
      config: DEFAULT_CONFIG,
      availability: null,
      bookingsEnabled: false,
    });
  });
});
