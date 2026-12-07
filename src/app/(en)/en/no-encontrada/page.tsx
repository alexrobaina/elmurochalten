import { NotFoundView } from "@/components/NotFoundView";
import { notFoundMetadata } from "@/lib/metadata";

// Destino de las rutas desconocidas de este idioma (src/proxy.ts la sirve con estado 404).
// Es una página estática y no un notFound(): con layouts raíz por idioma, el not-found
// del segmento sale sin contenido en el HTML, y la página tiene que verse sin JS.
export const metadata = notFoundMetadata("en");

export default function Page() {
  return <NotFoundView locale="en" />;
}
