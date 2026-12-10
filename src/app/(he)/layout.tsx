import "../globals.css";
import { LocaleRoot, localeMetadata } from "@/components/LocalePages";
import { hebrewFontVariables } from "@/lib/fonts-he";

export const generateMetadata = localeMetadata("he");
export { viewport } from "@/lib/metadata";

export default function Layout({ children }: { children: React.ReactNode }) {
  return (
    <LocaleRoot locale="he" fonts={hebrewFontVariables}>
      {children}
    </LocaleRoot>
  );
}
