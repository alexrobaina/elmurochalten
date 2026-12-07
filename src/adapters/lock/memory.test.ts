import { describe, expect, it } from "vitest";
import { memoryLock } from "./memory";

describe("candado en memoria (mismo contrato que Upstash)", () => {
  it("SET NX PX: uno a la vez, vence solo y se suelta solo con su token", async () => {
    let t = 0;
    const c = memoryLock(() => t);
    const a = await c.acquire("lock:test:reservas", 10_000);
    expect(a).toBeTruthy();
    expect(await c.acquire("lock:test:reservas", 10_000)).toBeNull();
    await c.release("lock:test:reservas", "otro-token");
    expect(await c.acquire("lock:test:reservas", 10_000)).toBeNull();
    t = 10_001;
    const b = await c.acquire("lock:test:reservas", 10_000);
    expect(b).toBeTruthy();
    await c.release("lock:test:reservas", b!);
    expect(await c.acquire("lock:test:reservas", 10_000)).toBeTruthy();
  });

  it("cuenta intentos por ventana", async () => {
    let t = 0;
    const c = memoryLock(() => t);
    expect([await c.count("ip", 600), await c.count("ip", 600), await c.count("otra", 600)]).toEqual([1, 2, 1]);
    t = 600_001;
    expect(await c.count("ip", 600)).toBe(1);
  });
});
