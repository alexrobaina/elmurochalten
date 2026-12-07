// Panel · Semana (AD-19, Flujo 5): abrir y cerrar días, cerrar varios días y cerrar unas horas.
import type { Metadata } from "next";
import { Suspense } from "react";
import { PanelBar } from "@/components/panel/PanelBar";
import { ReadBanner, Loading, Header } from "@/components/panel/Header";
import { SyncRecent } from "@/components/panel/PanelClient";
import { Week } from "@/components/panel/Week";
import { buildWeek, hasNotices } from "@/features/bookings/board";
import { loadPanel } from "@/lib/panel/data";
import { requireSession } from "@/lib/panel/session";
import { noticesOf, contextOf, recentOf } from "@/lib/panel/view";

export const metadata: Metadata = { title: "Semana" };

export default function Page() {
  return (
    <Suspense fallback={<Loading title="Semana" />}>
      <Content />
    </Suspense>
  );
}

async function Content() {
  const { configDown } = await requireSession("/panel/semana");
  const read = configDown ? ({ ok: false } as const) : await loadPanel();
  if (!read.ok) {
    return (
      <div className="pn-app" id="pn-app">
        <ReadBanner />
        <main className="pn-main">
          <Header title="Semana" />
        </main>
        <PanelBar current="semana" hasNotices={false} />
      </div>
    );
  }
  const d = read.data;
  const context = contextOf(d);
  return (
    <div className="pn-app" id="pn-app">
      <main className="pn-main">
        <Header title="Semana" />
        <p className="pn-texto pn-bajada">Los próximos {d.config.dias_reserva_max} días. La web lo ve en su próxima carga.</p>
        <Week days={buildWeek(d.schedules, d.snapshot, d.config, d.now)} context={context} />
      </main>
      <PanelBar current="semana" hasNotices={hasNotices(noticesOf(d))} />
      <SyncRecent items={recentOf(d)} today={context.today} />
    </div>
  );
}
