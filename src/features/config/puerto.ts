import type { Resultado } from "@/lib/resultado";
import type { FilaConfig } from "./tipos";

export interface ConfigRepo {
  leerConfig(): Promise<Resultado<FilaConfig[], "servicio_no_disponible">>;
}
