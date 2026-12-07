import type { Result } from "@/lib/result";
import type { RawMenu } from "./types";

export interface MenuRepo {
  readMenu(): Promise<Result<RawMenu, "servicio_no_disponible">>;
}
