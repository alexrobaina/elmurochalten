import { LocaleOff } from "@/components/LocalePages";
import { notFoundMetadata } from "@/lib/metadata";

// Reached only through notFound(): the home of this language while the owner has it switched off (AD-9), in Spanish.
export const metadata = notFoundMetadata("es");

export default function NotFound() {
  return <LocaleOff locale="pt" />;
}
