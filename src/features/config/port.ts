import type { Resultado } from "@/lib/result";
import type { FilaConfig } from "./types";

export interface ConfigRepo {
  leerConfig(): Promise<Resultado<FilaConfig[], "servicio_no_disponible">>;
}
