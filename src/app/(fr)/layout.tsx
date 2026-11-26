import "../globals.css";
import { Raiz } from "@/components/Raiz";
import { buildMetadata } from "@/lib/metadata";

export const metadata = buildMetadata("fr");
export { viewport } from "@/lib/metadata";

export default function Layout({ children }: { children: React.ReactNode }) {
  return <Raiz idioma="fr">{children}</Raiz>;
}
