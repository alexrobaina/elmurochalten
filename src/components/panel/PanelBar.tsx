// Barra del panel (EXPERIENCE.md): Hoy · Semana · Nueva · Avisos, con aria-current en la pantalla actual y un
// punto en Avisos cuando alguna de las cuatro primeras secciones tiene algo (sin número).
import Link from "next/link";

const SECTIONS = [
  { id: "hoy", href: "/panel", text: "Hoy" },
  { id: "semana", href: "/panel/semana", text: "Semana" },
  { id: "nueva", href: "/panel/nueva", text: "Nueva" },
  { id: "avisos", href: "/panel/avisos", text: "Avisos" },
] as const;

export type MenuSection = (typeof SECTIONS)[number]["id"];

export function PanelBar({ current, hasNotices }: { current: MenuSection | null; hasNotices: boolean }) {
  return (
    <nav className="pn-barra" aria-label="Secciones">
      <ul>
        {SECTIONS.map((s) => (
          <li key={s.id}>
            <Link href={s.href} aria-current={current === s.id ? "page" : undefined} className={s.id === "avisos" && hasNotices ? "pn-punto" : undefined}>
              {s.text}
              {s.id === "avisos" && hasNotices ? <span className="sr-only">, hay avisos</span> : null}
            </Link>
          </li>
        ))}
      </ul>
    </nav>
  );
}
