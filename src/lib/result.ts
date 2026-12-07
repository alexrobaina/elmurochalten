// Convención de resultados de los servicios (ver arquitectura, "Resultados"):
// { ok: true, data } | { ok: false, error }, con los códigos cerrados de AD-15.
export type Resultado<T, E extends string = string> = { ok: true; data: T } | { ok: false; error: E };

export const ok = <T>(data: T): { ok: true; data: T } => ({ ok: true, data });
export const falla = <E extends string>(error: E): { ok: false; error: E } => ({ ok: false, error });
