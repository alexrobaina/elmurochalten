import { beforeEach, describe, expect, it } from "vitest";
import { conRespaldo, olvidarRespaldos } from "./fallback";

describe("respaldo de lecturas de Sheets", () => {
  beforeEach(() => olvidarRespaldos());
  const caida = () => Promise.reject(new Error("503"));

  it("sirve el último dato bueno si la lectura falla", async () => {
    expect(await conRespaldo(async () => "v1", "k")).toBe("v1");
    expect(await conRespaldo(caida, "k")).toBe("v1");
    expect(await conRespaldo(async () => null, "k")).toBe("v1");
  });

  it("sin dato previo y lectura null (build): null, la página sale sin carta y con aviso", async () => {
    expect(await conRespaldo(async () => null, "k")).toBeNull();
  });

  it("sin dato previo en ejecución: relanza para que Next conserve la versión anterior", async () => {
    await expect(conRespaldo(caida, "k")).rejects.toThrow("503");
  });
});
