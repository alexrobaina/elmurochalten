import type { Resultado } from "@/lib/result";
import type { CartaCruda } from "./types";

export interface CartaRepo {
  leerCarta(): Promise<Resultado<CartaCruda, "servicio_no_disponible">>;
}
