import { sources } from "@/lib/fonts";
import type { Locale } from "@/lib/i18n";
import { scriptIntro } from "@/lib/intro";

/** <html> de cada idioma: cada uno tiene su layout raíz con su `lang` (AD-9). */
export function Root({ locale, children }: { locale: Locale; children: React.ReactNode }) {
  // suppressHydrationWarning en <html>: scriptIntro le agrega las clases de la intro antes de hidratar (a propósito).
  return (
    <html lang={locale} className={sources} suppressHydrationWarning>
      {/* eslint-disable-next-line @next/next/no-head-element -- App Router: <head> del layout raíz, para el script de la intro antes de pintar */}
      <head>
        <script dangerouslySetInnerHTML={{ __html: scriptIntro }} />
      </head>
      {/* Extensiones del navegador (ColorZilla, Grammarly…) agregan atributos al <body> antes de hidratar: se ignoran solo en este elemento. */}
      <body suppressHydrationWarning>{children}</body>
    </html>
  );
}
