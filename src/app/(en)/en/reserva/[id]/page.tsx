import { Suspense } from "react";
import { BookingFrame, BookingPage } from "@/components/BookingPage";
import { bookingMetadata } from "@/lib/metadata";

// Booking page, reached from the mail link (cancelLink). The id and signature are request
// data: they are read inside <Suspense> (cacheComponents).
export const metadata = bookingMetadata("en");

type Props = { params: Promise<{ id: string }>; searchParams: Promise<Record<string, string | string[] | undefined>> };

export default function Page({ params, searchParams }: Props) {
  return (
    <Suspense fallback={<BookingFrame locale="en" />}>
      {Promise.all([params, searchParams]).then(([{ id }, sp]) => (
        <BookingPage locale="en" id={id} signature={typeof sp.f === "string" ? sp.f : ""} />
      ))}
    </Suspense>
  );
}
