// Panel root layout (AD-8): <html lang="es">, Spanish only, with its own CSS (panel.css, with the site's
// tokens). It does not read the session: each page and each action checks it (with cacheComponents, whatever
// reads cookies() goes inside <Suspense>).
import "./panel.css";
import type { Metadata, Viewport } from "next";
import { PanelClient } from "@/components/panel/PanelClient";
import { fontVariables } from "@/lib/fonts";

export const metadata: Metadata = {
  title: { default: "Panel · El Muro", template: "%s · Panel · El Muro" },
  robots: { index: false, follow: false },
  icons: { icon: "/favicon.svg" },
};

export const viewport: Viewport = { themeColor: "#2E1E15", width: "device-width", initialScale: 1, viewportFit: "cover" };

export default function Layout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="es" className={fontVariables}>
      <body className="pn-body" suppressHydrationWarning>
        <PanelClient>{children}</PanelClient>
      </body>
    </html>
  );
}
