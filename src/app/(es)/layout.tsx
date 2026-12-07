import "../globals.css";
import { Raiz } from "@/components/Root";
import { buildMetadata } from "@/lib/metadata";

export const metadata = buildMetadata("es");
export { viewport } from "@/lib/metadata";

export default function Layout({ children }: { children: React.ReactNode }) {
  return <Raiz idioma="es">{children}</Raiz>;
}
