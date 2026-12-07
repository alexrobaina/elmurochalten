// Barra del panel (EXPERIENCE.md): Hoy · Semana · Nueva · Avisos, con aria-current en la pantalla actual y un
// punto en Avisos cuando alguna de las cuatro primeras secciones tiene algo (sin número).
import Link from "next/link";

const SECTIONS = [
  { id: "today", href: "/panel", text: "Hoy" },
  { id: "week", href: "/panel/semana", text: "Semana" },
  { id: "new", href: "/panel/nueva", text: "Nueva" },
  { id: "notices", href: "/panel/avisos", text: "Avisos" },
] as const;

export type PanelSection = (typeof SECTIONS)[number]["id"];

export function PanelBar({ current, hasNotices }: { current: PanelSection | null; hasNotices: boolean }) {
  return (
    <nav className="pn-bar" aria-label="Secciones">
      <ul>
        {SECTIONS.map((s) => (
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
