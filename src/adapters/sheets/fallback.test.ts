import { beforeEach, describe, expect, it } from "vitest";
import { withFallback, forgetFallbacks } from "./fallback";

describe("respaldo de lecturas de Sheets", () => {
  beforeEach(() => forgetFallbacks());
  const down = () => Promise.reject(new Error("503"));

  it("sirve el último dato bueno si la lectura falla", async () => {
    expect(await withFallback(async () => "v1", "k")).toBe("v1");
    expect(await withFallback(down, "k")).toBe("v1");
    expect(await withFallback(async () => null, "k")).toBe("v1");
  });

  it("sin dato previo y lectura null (build): null, la página sale sin carta y con aviso", async () => {
    expect(await withFallback(async () => null, "k")).toBeNull();
  });

  it("sin dato previo en ejecución: relanza para que Next conserve la versión anterior", async () => {
    await expect(withFallback(down, "k")).rejects.toThrow("503");
  });
});
