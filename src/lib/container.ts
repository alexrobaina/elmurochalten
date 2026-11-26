// Composición: la interfaz nunca importa un adaptador directo, los recibe armados desde acá.
// DATA_SOURCE=local usa datos de ejemplo; producción usa siempre la planilla (AD-1).
import type { CartaRepo } from "@/features/carta/puerto";
import type { ConfigRepo } from "@/features/config/puerto";
import type { HorariosRepo } from "@/features/reservas/puerto";
import { env } from "./env";

export type Repos = { carta: CartaRepo; config: ConfigRepo; horarios: HorariosRepo };

let repos: Promise<Repos> | undefined;

export function getRepos(): Promise<Repos> {
  return (repos ??= (async () => {
    const m = env().DATA_SOURCE === "sheets" ? await import("@/adapters/sheets") : await import("@/adapters/local");
    return { carta: m.cartaRepo, config: m.configRepo, horarios: m.horariosRepo };
  })());
}
