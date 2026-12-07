// Layout raíz del panel (AD-8): <html lang="es">, solo en español, con su propio CSS (panel.css, con los tokens
// del sitio). No lee la sesión: cada página y cada acción la verifican (con cacheComponents, lo que lee
// cookies() va dentro de <Suspense>).
import "./panel.css";
import type { Metadata, Viewport } from "next";
import { PanelCliente } from "@/components/panel/PanelCliente";
import { fuentes } from "@/lib/fonts";

export const metadata: Metadata = {
  title: { default: "Panel · El Muro", template: "%s · Panel · El Muro" },
  robots: { index: false, follow: false },
  icons: { icon: "/favicon.svg" },
};

export const viewport: Viewport = { themeColor: "#2E1E15", width: "device-width", initialScale: 1, viewportFit: "cover" };

export default function Layout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="es" className={fuentes}>
      <body className="pn-body" suppressHydrationWarning>
        <PanelCliente>{children}</PanelCliente>
      </body>
    </html>
  );
}
