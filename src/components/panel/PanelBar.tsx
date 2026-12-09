// Panel bar (EXPERIENCE.md): Hoy · Semana · Nueva · Avisos (· Carta · Textos, only for carta_emails, AD-21), with aria-current
// on the current screen and a dot on Avisos when any of the first four sections has something (no count).
import Link from "next/link";

const SECTIONS = [
  { id: "today", href: "/panel", text: "Hoy" },
  { id: "week", href: "/panel/semana", text: "Semana" },
  { id: "new", href: "/panel/nueva", text: "Nueva" },
  { id: "notices", href: "/panel/avisos", text: "Avisos" },
  { id: "menu", href: "/panel/carta", text: "Carta" },
  { id: "texts", href: "/panel/textos", text: "Textos" },
] as const;

/** Tabs only for whoever edits the content (carta_emails): the same permission for the menu and the site texts. */
const CONTENT = new Set<string>(["menu", "texts"]);

export type PanelSection = (typeof SECTIONS)[number]["id"];

/** `menu`: the email can edit the content (Carta and Textos). */
export function PanelBar({ current, hasNotices, menu = false }: { current: PanelSection | null; hasNotices: boolean; menu?: boolean }) {
  const sections = SECTIONS.filter((s) => !CONTENT.has(s.id) || menu);
  return (
    <nav className="pn-bar" aria-label="Secciones">
      <ul>
        {sections.map((s) => (
          <li key={s.id}>
            <Link href={s.href} aria-current={current === s.id ? "page" : undefined} className={s.id === "notices" && hasNotices ? "pn-dot" : undefined}>
              {s.text}
              {s.id === "notices" && hasNotices ? <span className="sr-only">, hay avisos</span> : null}
            </Link>
          </li>
        ))}
      </ul>
    </nav>
  );
}
