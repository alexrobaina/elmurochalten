// Panel · Textos (AD-21, part 2): the site's fixed texts (cover, the house, a day, menu titles, the place, where we are,
// bookings and footer) in every enabled language. The same permission as Carta (carta_emails and Lenga): the rest of the team gets a
// "no access" notice and doesn't see the tab. Without the Textos tab in the spreadsheet, it says so and saves nothing.
import type { Metadata } from "next";
import { Suspense } from "react";
import { PanelBar } from "@/components/panel/PanelBar";
import { ReadBanner, Loading, Header } from "@/components/panel/Header";
import { TextsEditor } from "@/components/panel/TextsEditor";
import { hasNotices } from "@/features/bookings/board";
import { getTranslator } from "@/lib/container";
import { loadPanel } from "@/lib/panel/data";
import { requireSession } from "@/lib/panel/session";
import { loadTextsEditor } from "@/lib/panel/texts";
import { noticesOf } from "@/lib/panel/view";


// "Traducir lo que falta" runs as a server action of this page: up to 30 s per attempt and one retry with seven languages.
export const maxDuration = 90;
export const metadata: Metadata = { title: "Textos" };

export default function Page() {
  return (
    <Suspense fallback={<Loading title="Textos" />}>
      <Content />
    </Suspense>
  );
}

async function Content() {
  const { configDown: panelConfigDown, menuAccess } = await requireSession("/panel/textos");
  // Config down (for the panel or for carta_emails): the error band, never "no access".
  const configDown = panelConfigDown || menuAccess === "config_down";
  if (menuAccess === "no") {
    return (
      <div className="pn-app" id="pn-app">
        <main className="pn-main">
          <Header title="Textos" />
          <p className="pn-message" role="alert">
            No tenés acceso a los textos de la web.
          </p>
          <p className="pn-text pn-subtitle pn-after-message">
            Los editan solo los mails que están en <b>carta_emails</b>, en la hoja Config de la planilla. Si tenés que cambiar un texto, pedile a quien la administra que sume el tuyo.
          </p>
        </main>
        <PanelBar current={null} hasNotices={false} menu={false} />
      </div>
    );
  }
  // The bookings read is only for the Avisos dot: if it fails, the texts still open.
  const [read, panel, translator] = await Promise.all([configDown ? null : loadTextsEditor(), configDown ? ({ ok: false } as const) : loadPanel(), getTranslator().catch(() => null)]);
  const notices = panel.ok ? hasNotices(noticesOf(panel.data)) : false;
  if (read && !read.ok && read.error === "sheet_missing") {
    return (
      <div className="pn-app" id="pn-app">
        <main className="pn-main">
          <Header title="Textos" />
          <p className="pn-message" role="alert">
            Falta migrar la planilla: todavía no tiene la hoja Textos.
          </p>
          <p className="pn-text pn-subtitle pn-after-message">
            Mientras tanto la web muestra los textos de siempre y acá no se puede guardar nada. Avisale a Lenga para que corra la migración.
          </p>
        </main>
        <PanelBar current="texts" hasNotices={notices} menu />
      </div>
    );
  }
  if (!read || !read.ok) {
    return (
      <div className="pn-app" id="pn-app">
        <ReadBanner />
        <main className="pn-main">
          <Header title="Textos" />
        </main>
        <PanelBar current="texts" hasNotices={notices} menu={!configDown} />
      </div>
    );
  }
  return (
    <div className="pn-app" id="pn-app">
      <main className="pn-main">
        <Header title="Textos" />
        <p className="pn-text pn-subtitle">Los textos de la web, por bloque y en el orden de la página. Lo que guardes se ve en la web en unos segundos.</p>
        <TextsEditor groups={read.data} locales={read.locales} canTranslate={translator !== null} />
      </main>
      <PanelBar current="texts" hasNotices={notices} menu />
    </div>
  );
}
