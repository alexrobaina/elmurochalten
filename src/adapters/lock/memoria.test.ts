import { describe, expect, it } from "vitest";
import { candadoMemoria } from "./memoria";

describe("candado en memoria (mismo contrato que Upstash)", () => {
  it("SET NX PX: uno a la vez, vence solo y se suelta solo con su token", async () => {
    let t = 0;
    const c = candadoMemoria(() => t);
    const a = await c.tomar("lock:test:reservas", 10_000);
    expect(a).toBeTruthy();
    expect(await c.tomar("lock:test:reservas", 10_000)).toBeNull();
    await c.soltar("lock:test:reservas", "otro-token");
    expect(await c.tomar("lock:test:reservas", 10_000)).toBeNull();
    t = 10_001;
    const b = await c.tomar("lock:test:reservas", 10_000);
    expect(b).toBeTruthy();
    await c.soltar("lock:test:reservas", b!);
    expect(await c.tomar("lock:test:reservas", 10_000)).toBeTruthy();
  });

  it("cuenta intentos por ventana", async () => {
    let t = 0;
    const c = candadoMemoria(() => t);
    expect([await c.contar("ip", 600), await c.contar("ip", 600), await c.contar("otra", 600)]).toEqual([1, 2, 1]);
    t = 600_001;
    expect(await c.contar("ip", 600)).toBe(1);
  });
});
