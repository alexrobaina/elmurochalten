import type { Result } from "@/lib/result";
import type { ConfigRow } from "./types";

export interface ConfigRepo {
  readConfig(): Promise<Result<ConfigRow[], "servicio_no_disponible">>;
}
