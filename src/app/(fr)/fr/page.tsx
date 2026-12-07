import { Sitio } from "@/components/Site";
import { cargarSitio } from "@/lib/site-data";

export default async function Page() {
  return <Sitio idioma="fr" datos={await cargarSitio("fr")} />;
}
