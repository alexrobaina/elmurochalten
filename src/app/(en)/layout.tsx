import "../globals.css";
import { LocaleRoot, localeMetadata } from "@/components/LocalePages";

export const generateMetadata = localeMetadata("en");
export { viewport } from "@/lib/metadata";

export default function Layout({ children }: { children: React.ReactNode }) {
  return (
    <LocaleRoot locale="en">
      {children}
    </LocaleRoot>
  );
}
