// Barra del panel (EXPERIENCE.md): Hoy · Semana · Nueva · Avisos, con aria-current en la pantalla actual y un
// punto en Avisos cuando alguna de las cuatro primeras secciones tiene algo (sin número).
import Link from "next/link";

const SECCIONES = [
  { id: "hoy", href: "/panel", texto: "Hoy" },
  { id: "semana", href: "/panel/semana", texto: "Semana" },
  { id: "nueva", href: "/panel/nueva", texto: "Nueva" },
  { id: "avisos", href: "/panel/avisos", texto: "Avisos" },
] as const;

export type Seccion = (typeof SECCIONES)[number]["id"];

export function BarraPanel({ actual, hayAvisos }: { actual: Seccion | null; hayAvisos: boolean }) {
  return (
    <nav className="pn-barra" aria-label="Secciones">
      <ul>
        {SECCIONES.map((s) => (
          <li key={s.id}>
            <Link href={s.href} aria-current={actual === s.id ? "page" : undefined} className={s.id === "avisos" && hayAvisos ? "pn-punto" : undefined}>
              {s.texto}
              {s.id === "avisos" && hayAvisos ? <span className="sr-only">, hay avisos</span> : null}
            </Link>
          </li>
        ))}
      </ul>
    </nav>
  );
}
