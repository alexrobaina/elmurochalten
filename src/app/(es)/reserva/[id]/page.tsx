import { LocaleBooking } from "@/components/LocalePages";
import { bookingMetadata } from "@/lib/metadata";

// Booking page, reached from the mail link (cancelLink).
export const metadata = bookingMetadata("es");

type Props = { params: Promise<{ id: string }>; searchParams: Promise<Record<string, string | string[] | undefined>> };

export default function Page(props: Props) {
  return <LocaleBooking locale="es" {...props} />;
}
