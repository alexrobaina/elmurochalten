import { NotFoundView } from "@/components/NotFoundView";
import { notFoundMetadata } from "@/lib/metadata";

// Target for this locale's unknown routes (src/proxy.ts serves it with a 404 status).
// It is a static page, not a notFound(): with one root layout per locale, the segment's
// not-found ships with no content in the HTML, and the page has to work without JS.
export const metadata = notFoundMetadata("fr");

export default function Page() {
  return <NotFoundView locale="fr" />;
}
