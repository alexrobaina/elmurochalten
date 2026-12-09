// Panel · Ajustes (AD-21, part 3b): arrival times, tables and the restaurant's details (Horarios, Mesas and Config). The
// same permission as Carta and Textos (carta_emails and Lenga): the rest of the team gets a "no access" notice and
// doesn't see the tab.
import type { Metadata } from "next";
import { Suspense } from "react";
import { PanelBar } from "@/components/panel/PanelBar";
import { ReadBanner, Loading, Header } from "@/components/panel/Header";
import { SettingsEditor } from "@/components/panel/SettingsEditor";
import { hasNotices } from "@/features/bookings/board";
import { loadPanel } from "@/lib/panel/data";
import { requireSession } from "@/lib/panel/session";
import { loadSettingsEditor } from "@/lib/panel/settings";
import { noticesOf } from "@/lib/panel/view";

export const metadata: Metadata = { title: "Ajustes" };

export default function Page() {
  return (
    <Suspense fallback={<Loading title="Ajustes" />}>
      <Content />
    </Suspense>
  );
}

async function Content() {
  const { configDown: panelConfigDown, menuAccess } = await requireSession("/panel/ajustes");
  // Config down (for the panel or for carta_emails): the error band, never "no access".
  const configDown = panelConfigDown || menuAccess === "config_down";
  if (menuAccess === "no") {
    return (
      <div className="pn-app" id="pn-app">
        <main className="pn-main">
          <Header title="Ajustes" />
          <p className="pn-message" role="alert">
            No tenés acceso a los ajustes.
          </p>
          <p className="pn-text pn-subtitle pn-after-message">
            Los cambian solo los mails que están en <b>carta_emails</b>, en la hoja Config de la planilla. Si tenés que cambiar un horario o una mesa, pedile a quien la administra que sume el tuyo.
          </p>
        </main>
        <PanelBar current={null} hasNotices={false} menu={false} />
      </div>
    );
  }
  // The bookings read is only for the Avisos dot: if it fails, the settings still open.
  const [read, panel] = await Promise.all([configDown ? ({ ok: false } as const) : loadSettingsEditor(), configDown ? ({ ok: false } as const) : loadPanel()]);
  const notices = panel.ok ? hasNotices(noticesOf(panel.data)) : false;
  if (!read.ok) {
    return (
      <div className="pn-app" id="pn-app">
        <ReadBanner />
        <main className="pn-main">
          <Header title="Ajustes" />
        </main>
        {/* Config down: no content tabs (access unknown), so none is marked current, like the no-access notice. */}
        <PanelBar current={configDown ? null : "settings"} hasNotices={notices} menu={!configDown} />
      </div>
    );
  }
  return (
    <div className="pn-app" id="pn-app">
      <main className="pn-main">
        <Header title="Ajustes" />
        <p className="pn-text pn-subtitle">Horarios, mesas y datos del local. Lo que guardes lo usa la web para las reservas en unos segundos; las reservas ya hechas no cambian.</p>
        <SettingsEditor data={read.data} />
      </main>
      <PanelBar current="settings" hasNotices={notices} menu />
    </div>
  );
}
