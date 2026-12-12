// Panel · Carta (AD-21): sections and dishes in every enabled language, with photos. Only for carta_emails (and Lenga): the rest of
// the team gets a "no access" notice and doesn't see the tab.
import type { Metadata } from "next";
import { Suspense } from "react";
import { PanelBar } from "@/components/panel/PanelBar";
import { ReadBanner, Loading, Header } from "@/components/panel/Header";
import { MenuEditor } from "@/components/panel/MenuEditor";
import { MenuQr } from "@/components/panel/MenuQr";
import { hasNotices } from "@/features/bookings/board";
import { getTranslator } from "@/lib/container";
import { loadPanel } from "@/lib/panel/data";
import { loadMenuEditor } from "@/lib/panel/menu";
import { requireSession } from "@/lib/panel/session";
import { noticesOf } from "@/lib/panel/view";


// "Traducir lo que falta" runs as a server action of this page: up to 30 s per attempt and one retry with seven languages.
export const maxDuration = 90;
export const metadata: Metadata = { title: "Carta" };

export default function Page() {
  return (
    <Suspense fallback={<Loading title="Carta" />}>
      <Content />
    </Suspense>
  );
}

async function Content() {
  const { configDown: panelConfigDown, menuAccess } = await requireSession("/panel/carta");
  // Config down (for the panel or for carta_emails): the error band, never "no access".
  const configDown = panelConfigDown || menuAccess === "config_down";
  if (menuAccess === "no") {
    return (
      <div className="pn-app" id="pn-app">
        <main className="pn-main">
          <Header title="Carta" />
          <p className="pn-message" role="alert">
            No tenés acceso a la carta.
          </p>
          <p className="pn-text pn-subtitle pn-after-message">
            La editan solo los mails que están en <b>carta_emails</b>, en la hoja Config de la planilla. Si tenés que cambiar un plato, pedile a quien la administra que sume el tuyo.
          </p>
        </main>
        <PanelBar current={null} hasNotices={false} menu={false} />
      </div>
    );
  }
  // The bookings read is only for the Avisos dot: if it fails, the menu still opens.
  const [read, panel, translator] = await Promise.all([
    configDown ? ({ ok: false } as const) : loadMenuEditor(),
    configDown ? ({ ok: false } as const) : loadPanel(),
    getTranslator().catch(() => null),
  ]);
  const notices = panel.ok ? hasNotices(noticesOf(panel.data)) : false;
  if (!read.ok) {
    return (
      <div className="pn-app" id="pn-app">
        <ReadBanner />
        <main className="pn-main">
          <Header title="Carta" />
        </main>
        <PanelBar current="menu" hasNotices={notices} menu={!configDown} />
      </div>
    );
  }
  return (
    <div className="pn-app" id="pn-app">
      <main className="pn-main">
        <Header title="Carta" />
        <p className="pn-text pn-subtitle">Lo que guardes acá se ve en la web en unos segundos, en todos sus idiomas.</p>
        <MenuQr />
        <MenuEditor data={read.data} canTranslate={translator !== null} />
      </main>
      <PanelBar current="menu" hasNotices={notices} menu />
    </div>
  );
}
