import { NoEncontrada } from "@/components/NotFoundView";
import { metadataNoEncontrada } from "@/lib/metadata";

export const metadata = metadataNoEncontrada("es");

export default function NotFound() {
  return <NoEncontrada idioma="es" />;
}
