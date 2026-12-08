// Panel · Avisos (Notices): failed mails, bookings on closed days, to review, rows with problems, new ones and
// cancellations.
import type { Metadata } from "next";
import { Suspense } from "react";
import { Notices } from "@/components/panel/Notices";
import { PanelBar } from "@/components/panel/PanelBar";
import { ReadBanner, Loading, Header } from "@/components/panel/Header";
import { SyncRecent } from "@/components/panel/PanelClient";
import { hasNotices } from "@/features/bookings/board";
import { loadPanel } from "@/lib/panel/data";
import { requireSession } from "@/lib/panel/session";
import { noticesOf, contextOf, recentOf } from "@/lib/panel/view";

export const metadata: Metadata = { title: "Avisos" };

export default function Page() {
  return (
    <Suspense fallback={<Loading title="Avisos" />}>
      <Content />
    </Suspense>
  );
}

async function Content() {
  const { configDown, menu } = await requireSession("/panel/avisos");
  const read = configDown ? ({ ok: false } as const) : await loadPanel();
  if (!read.ok) {
    return (
      <div className="pn-app" id="pn-app">
        <ReadBanner />
        <main className="pn-main">
          <Header title="Avisos" />
        </main>
        <PanelBar current="notices" hasNotices={false} menu={menu} />
      </div>
    );
  }
  const d = read.data;
  const notices = noticesOf(d);
  const context = contextOf(d);
  return (
    <div className="pn-app" id="pn-app">
      <main className="pn-main">
        <Header title="Avisos" />
        <Notices notices={notices} context={context} />
      </main>
      <PanelBar current="notices" hasNotices={hasNotices(notices)} menu={menu} />
      <SyncRecent items={recentOf(d)} today={context.today} />
    </div>
  );
}
