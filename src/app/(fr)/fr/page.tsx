import { Sitio } from "@/components/Sitio";
import { cargarSitio } from "@/lib/datos";

export default async function Page() {
  return <Sitio idioma="fr" datos={await cargarSitio("fr")} />;
}
