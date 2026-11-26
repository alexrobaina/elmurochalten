import { NoEncontrada } from "@/components/NoEncontrada";
import { metadataNoEncontrada } from "@/lib/metadata";

// Destino de las rutas desconocidas de este idioma (src/proxy.ts la sirve con estado 404).
// Es una página estática y no un notFound(): con layouts raíz por idioma, el not-found
// del segmento sale sin contenido en el HTML, y la página tiene que verse sin JS.
export const metadata = metadataNoEncontrada("en");

export default function Page() {
  return <NoEncontrada idioma="en" />;
}
