import { fontVariables } from "@/lib/fonts";
import { DIR, LANG_TAG, type Locale } from "@/lib/i18n";
import { scriptIntro } from "@/lib/intro";

/**
 * <html> for each locale: each one has its own root layout with its `lang` and direction (AD-9; Hebrew is right to
 * left). `fonts`: extra font variables of that locale only (Hebrew).
 */
export function Root({ locale, fonts, children }: { locale: Locale; fonts?: string; children: React.ReactNode }) {
  // suppressHydrationWarning on <html>: scriptIntro adds the intro classes before hydration (on purpose).
  return (
    <html lang={LANG_TAG[locale]} dir={DIR[locale]} className={fonts ? `${fontVariables} ${fonts}` : fontVariables} suppressHydrationWarning>
      {/* eslint-disable-next-line @next/next/no-head-element -- App Router: <head> of the root layout, for the intro script before first paint */}
      <head>
        <script dangerouslySetInnerHTML={{ __html: scriptIntro }} />
      </head>
      {/* Browser extensions (ColorZilla, Grammarly…) add attributes to <body> before hydration: ignored on this element only. */}
      <body suppressHydrationWarning>{children}</body>
    </html>
  );
}
