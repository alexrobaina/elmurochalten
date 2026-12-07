// Panel · Nueva (Flujo 4): una reserva que llegó por teléfono o WhatsApp.
import type { Metadata } from "next";
import { Suspense } from "react";
import { PanelBar } from "@/components/panel/PanelBar";
import { ReadBanner, Loading, Header } from "@/components/panel/Header";
import { BookingForm } from "@/components/panel/BookingForm";
import { SyncRecent } from "@/components/panel/PanelClient";
import { hasNotices } from "@/features/bookings/board";
import { isDate } from "@/lib/dates";
import { loadPanel } from "@/lib/panel/data";
import { requireSession } from "@/lib/panel/session";
import { noticesOf, contextOf, recentOf } from "@/lib/panel/view";

export const metadata: Metadata = { title: "Nueva reserva" };

type Props = { searchParams: Promise<{ dia?: string | string[] }> };

export default function Page({ searchParams }: Props) {
  return (
    <Suspense fallback={<Loading title="Nueva reserva" />}>
      <Content searchParams={searchParams} />
    </Suspense>
  );
}

async function Content({ searchParams }: Props) {
  const { dia: day } = await searchParams;
  const { configDown } = await requireSession("/panel/nueva");
  const read = configDown ? ({ ok: false } as const) : await loadPanel();
  if (!read.ok) {
    return (
      <div className="pn-app" id="pn-app">
        <ReadBanner />
        <main className="pn-main">
          <Header title="Nueva reserva" />
        </main>
        <PanelBar current="nueva" hasNotices={false} />
      </div>
    );
  }
  const d = read.data;
  const context = contextOf(d);
  const date = typeof day === "string" && isDate(day) && day >= context.today ? day : context.today;
  return (
    <div className="pn-app" id="pn-app">
      <main className="pn-main">
        <Header title="Nueva reserva" />
        <BookingForm mode="nueva" context={context} initialDate={date} />
      </main>
      <PanelBar current="nueva" hasNotices={hasNotices(noticesOf(d))} />
      <SyncRecent items={recentOf(d)} today={context.today} />
    </div>
  );
}
