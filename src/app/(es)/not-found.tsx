import { NotFoundView } from "@/components/NotFoundView";
import { notFoundMetadata } from "@/lib/metadata";

export const metadata = notFoundMetadata("es");

export default function NotFound() {
  return <NotFoundView locale="es" />;
}
