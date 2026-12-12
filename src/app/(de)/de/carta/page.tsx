import { LocaleMenu, localeMenuMetadata } from "@/components/LocalePages";

// The menu page (12/12/2026). The printed QR leads to /carta.
export const generateMetadata = localeMenuMetadata("de");

export default function Page() {
  return <LocaleMenu locale="de" />;
}
