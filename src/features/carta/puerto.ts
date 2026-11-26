import type { Resultado } from "@/lib/resultado";
import type { CartaCruda } from "./tipos";

export interface CartaRepo {
  leerCarta(): Promise<Resultado<CartaCruda, "servicio_no_disponible">>;
}
