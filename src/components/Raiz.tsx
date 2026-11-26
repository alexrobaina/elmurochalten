import { fuentes } from "@/lib/fonts";
import type { Idioma } from "@/lib/i18n";
import { scriptIntro } from "@/lib/intro";

/** <html> de cada idioma: cada uno tiene su layout raíz con su `lang` (AD-9). */
export function Raiz({ idioma, children }: { idioma: Idioma; children: React.ReactNode }) {
  return (
    <html lang={idioma} className={fuentes}>
      {/* eslint-disable-next-line @next/next/no-head-element -- App Router: <head> del layout raíz, para el script de la intro antes de pintar */}
      <head>
        <script dangerouslySetInnerHTML={{ __html: scriptIntro }} />
      </head>
      <body>{children}</body>
    </html>
  );
}
