import { Site } from "@/components/Site";
import { loadSite } from "@/lib/site-data";

export default async function Page() {
  return <Site locale="fr" data={await loadSite("fr")} />;
}
