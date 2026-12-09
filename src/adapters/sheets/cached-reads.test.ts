// Textos is read on its own (AD-21): a missing tab is "not migrated" (cached briefly), never an error for the site.
import { beforeEach, describe, expect, it, vi } from "vitest";

const next = vi.hoisted(() => ({ cacheTag: vi.fn(), cacheLife: vi.fn() }));
const client = vi.hoisted(() => ({ batchGet: vi.fn() }));
vi.mock("next/cache", () => next);
vi.mock("./client", async (original) => ({ ...(await original<typeof import("./client")>()), batchGet: client.batchGet }));

const { readTextSheet, PUBLIC_SHEETS } = await import("./cached-reads");

beforeEach(() => {
  for (const f of [...Object.values(next), ...Object.values(client)]) f.mockReset();
});

describe("readTextSheet", () => {
  it("never part of the public batchGet: a missing Textos tab can't take the site down", () => {
    expect(PUBLIC_SHEETS).not.toContain("Textos");
  });

  it("reads only Textos, tagged sheet:texts, with the public tabs' freshness", async () => {
    client.batchGet.mockResolvedValue({ Textos: [["clave"]] });
    expect(await readTextSheet()).toEqual({ values: [["clave"]] });
    expect(client.batchGet).toHaveBeenCalledWith(["Textos"]);
    expect(next.cacheTag).toHaveBeenCalledWith("sheet:texts");
    expect(next.cacheLife).toHaveBeenCalledWith(expect.objectContaining({ revalidate: 600 }));
  });

  it("no tab (Sheets' 400): `missing`, cached for a minute", async () => {
    client.batchGet.mockRejectedValue(Object.assign(new Error("Unable to parse range: 'Textos'"), { code: 400 }));
    expect(await readTextSheet()).toEqual({ missing: true });
    expect(next.cacheLife).toHaveBeenCalledWith(expect.objectContaining({ revalidate: 60 }));
  });

  it("Sheets down at runtime: rethrown (the previous entry keeps being served; the repo falls back to the code)", async () => {
    client.batchGet.mockRejectedValue(new Error("503"));
    await expect(readTextSheet()).rejects.toThrow("503");
  });
});
