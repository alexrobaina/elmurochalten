import { fontVariables } from "@/lib/fonts";
import type { Locale } from "@/lib/i18n";
import { scriptIntro } from "@/lib/intro";

/** <html> for each locale: each one has its own root layout with its `lang` (AD-9). */
export function Root({ locale, children }: { locale: Locale; children: React.ReactNode }) {
  // suppressHydrationWarning on <html>: scriptIntro adds the intro classes before hydration (on purpose).
  return (
    <html lang={locale} className={fontVariables} suppressHydrationWarning>
      {/* eslint-disable-next-line @next/next/no-head-element -- App Router: <head> of the root layout, for the intro script before first paint */}
      <head>
        <script dangerouslySetInnerHTML={{ __html: scriptIntro }} />
      </head>
      {/* Browser extensions (ColorZilla, Grammarly…) add attributes to <body> before hydration: ignored on this element only. */}
      <body suppressHydrationWarning>{children}</body>
    </html>
  );
}
