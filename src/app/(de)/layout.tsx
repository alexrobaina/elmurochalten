import "../globals.css";
import { LocaleRoot, localeMetadata } from "@/components/LocalePages";

export const generateMetadata = localeMetadata("de");
export { viewport } from "@/lib/metadata";

export default function Layout({ children }: { children: React.ReactNode }) {
  return (
    <LocaleRoot locale="de">
      {children}
    </LocaleRoot>
  );
}
