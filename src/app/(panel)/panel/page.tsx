// Panel · Hoy (Today, EXPERIENCE.md, Flow 3): the day's table board, list and action sheet.
import type { Metadata } from "next";
import { Suspense } from "react";
import { PanelBar } from "@/components/panel/PanelBar";
import { ReadBanner, Loading, Header } from "@/components/panel/Header";
import { SyncRecent } from "@/components/panel/PanelClient";
import { TodayScreen } from "@/components/panel/TodayScreen";
import { longDate } from "@/components/panel/texts";
import { buildDay, hasNotices } from "@/features/bookings/board";
import { isDate, chaltenDate, addDays } from "@/lib/dates";
import { loadPanel } from "@/lib/panel/data";
import { requireSession } from "@/lib/panel/session";
import { noticesOf, contextOf, recentOf } from "@/lib/panel/view";

export const metadata: Metadata = { title: "Hoy" };

type Props = { searchParams: Promise<{ dia?: string | string[] }> };

export default function Page({ searchParams }: Props) {
  return (
    <Suspense fallback={<Loading title="Hoy" />}>
      <Today searchParams={searchParams} />
    </Suspense>
  );
}

async function Today({ searchParams }: Props) {
  const { dia: day } = await searchParams;
  const requestedDate = typeof day === "string" && isDate(day) ? day : null;
  const { configDown, menu } = await requireSession(requestedDate ? `/panel?dia=${requestedDate}` : "/panel");
  const read = configDown ? ({ ok: false } as const) : await loadPanel();
  if (!read.ok) {
    return (
      <div className="pn-app" id="pn-app">
        <ReadBanner />
        <main className="pn-main">
          <Header title="Hoy" />
        </main>
        <PanelBar current="today" hasNotices={false} menu={menu} />
      </div>
    );
  }
  const d = read.data;
  const today = chaltenDate(d.now);
  const date = requestedDate ?? today;
  const yesterday = addDays(today, -1);
  const tomorrow = addDays(today, 1);
  const current = date === today ? "today" : date === yesterday ? "yesterday" : date === tomorrow ? "tomorrow" : "other";
  const title = longDate(date);
  const dayData = buildDay({ date, schedules: d.schedules, snapshot: d.snapshot, config: d.config, now: d.now });
  return (
    <div className="pn-app" id="pn-app">
      <main className="pn-main pn-main-wide">
        <Header title={title} />
        <TodayScreen day={dayData} context={contextOf(d)} title={title} days={{ yesterday, today, tomorrow, current }} />
      </main>
      <PanelBar current="today" hasNotices={hasNotices(noticesOf(d))} menu={menu} />
      <SyncRecent items={recentOf(d)} today={today} />
    </div>
  );
}
