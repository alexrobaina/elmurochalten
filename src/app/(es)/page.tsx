import { Sitio } from "@/components/Sitio";
import { cargarSitio } from "@/lib/datos";

export default async function Page() {
  return <Sitio idioma="es" datos={await cargarSitio("es")} />;
}
