import { Site } from "@/components/Site";
import { loadSite } from "@/lib/site-data";

export default async function Page() {
  return <Site locale="es" data={await loadSite("es")} />;
}
