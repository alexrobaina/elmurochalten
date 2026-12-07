import { describe, expect, it } from "vitest";
import { memoryLock } from "./memory";

describe("in-memory lock (same contract as Upstash)", () => {
  it("SET NX PX: one at a time, expires on its own and is released only with its token", async () => {
    let t = 0;
    const c = memoryLock(() => t);
    const a = await c.acquire("lock:test:reservas", 10_000);
    expect(a).toBeTruthy();
    expect(await c.acquire("lock:test:reservas", 10_000)).toBeNull();
    await c.release("lock:test:reservas", "other-token");
    expect(await c.acquire("lock:test:reservas", 10_000)).toBeNull();
    t = 10_001;
    const b = await c.acquire("lock:test:reservas", 10_000);
    expect(b).toBeTruthy();
    await c.release("lock:test:reservas", b!);
    expect(await c.acquire("lock:test:reservas", 10_000)).toBeTruthy();
  });

  it("counts attempts per window", async () => {
    let t = 0;
    const c = memoryLock(() => t);
    expect([await c.count("ip", 600), await c.count("ip", 600), await c.count("other", 600)]).toEqual([1, 2, 1]);
    t = 600_001;
    expect(await c.count("ip", 600)).toBe(1);
  });
});
