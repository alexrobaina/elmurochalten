// Service result convention (see architecture, "Resultados"):
// { ok: true, data } | { ok: false, error }, with the closed codes of AD-15.
export type Result<T, E extends string = string> = { ok: true; data: T } | { ok: false; error: E };

export const ok = <T>(data: T): { ok: true; data: T } => ({ ok: true, data });
export const fail = <E extends string>(error: E): { ok: false; error: E } => ({ ok: false, error });
