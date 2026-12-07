import "../globals.css";
import { Root } from "@/components/Root";
import { buildMetadata } from "@/lib/metadata";

export const metadata = buildMetadata("es");
export { viewport } from "@/lib/metadata";

export default function Layout({ children }: { children: React.ReactNode }) {
  return <Root locale="es">{children}</Root>;
}
