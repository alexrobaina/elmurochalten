import type { Resultado } from "@/lib/resultado";
import type { Horario } from "./contrato";

export interface HorariosRepo {
  leerHorarios(): Promise<Resultado<Horario[], "servicio_no_disponible">>;
}
