import { beforeEach, describe, expect, it } from "vitest";
import { withFallback, forgetFallbacks } from "./fallback";

describe("Sheets read fallback", () => {
  beforeEach(() => forgetFallbacks());
  const down = () => Promise.reject(new Error("503"));

  it("serves the last good data if the read fails", async () => {
    expect(await withFallback(async () => "v1", "k")).toBe("v1");
    expect(await withFallback(down, "k")).toBe("v1");
    expect(await withFallback(async () => null, "k")).toBe("v1");
  });

  it("no previous data and a null read (build): null, the page renders without the menu and with a notice", async () => {
    expect(await withFallback(async () => null, "k")).toBeNull();
  });

  it("no previous data at runtime: rethrows so Next keeps the previous version", async () => {
    await expect(withFallback(down, "k")).rejects.toThrow("503");
  });
});
