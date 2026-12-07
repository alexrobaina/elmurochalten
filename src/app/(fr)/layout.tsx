import "../globals.css";
import { Root } from "@/components/Root";
import { buildMetadata } from "@/lib/metadata";

export const metadata = buildMetadata("fr");
export { viewport } from "@/lib/metadata";

export default function Layout({ children }: { children: React.ReactNode }) {
  return <Root locale="fr">{children}</Root>;
}
