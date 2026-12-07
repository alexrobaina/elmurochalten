import { fuentes } from "@/lib/fonts";
import type { Idioma } from "@/lib/i18n";
import { scriptIntro } from "@/lib/intro";

/** <html> de cada idioma: cada uno tiene su layout raíz con su `lang` (AD-9). */
export function Raiz({ idioma, children }: { idioma: Idioma; children: React.ReactNode }) {
  // suppressHydrationWarning en <html>: scriptIntro le agrega las clases de la intro antes de hidratar (a propósito).
  return (
    <html lang={idioma} className={fuentes} suppressHydrationWarning>
      {/* eslint-disable-next-line @next/next/no-head-element -- App Router: <head> del layout raíz, para el script de la intro antes de pintar */}
      <head>
        <script dangerouslySetInnerHTML={{ __html: scriptIntro }} />
      </head>
      {/* Extensiones del navegador (ColorZilla, Grammarly…) agregan atributos al <body> antes de hidratar: se ignoran solo en este elemento. */}
      <body suppressHydrationWarning>{children}</body>
    </html>
  );
}
