"use client";
// Carrusel de postales: scroll horizontal nativo con imán (se arrastra con el dedo, el trackpad o el mouse),
// flechas, contador y línea de avance. Sin GSAP: funciona igual con prefers-reduced-motion.
import { Children, useEffect, useRef, useState, type ReactNode } from "react";

type Props = { children: ReactNode; etiqueta: string; anterior: string; siguiente: string };

export function Carrusel({ children, etiqueta, anterior, siguiente }: Props) {
  const pista = useRef<HTMLDivElement>(null);
  const [actual, setActual] = useState(0);
  const [avance, setAvance] = useState(0);
  const total = Children.count(children);

  useEffect(() => {
    const el = pista.current;
    if (!el) return;
    const items = () => Array.from(el.children) as HTMLElement[];
    const inicio = () => parseFloat(getComputedStyle(el).scrollPaddingLeft) || 0;
    const medir = () => {
      const x = el.scrollLeft + inicio();
      let i = 0;
      items().forEach((it, k) => {
        if (it.offsetLeft <= x + 8) i = k;
      });
      const max = el.scrollWidth - el.clientWidth;
      if (max > 0 && el.scrollLeft >= max - 4) i = items().length - 1;
      setActual(i);
      setAvance(max > 0 ? el.scrollLeft / max : 0);
    };
    medir();
    el.addEventListener("scroll", medir, { passive: true });
    addEventListener("resize", medir);

    // Arrastre con mouse: se apaga el imán mientras se arrastra y vuelve al soltar.
    let x0 = 0;
    let s0 = 0;
    let arrastrando = false;
    let movio = false;
    const bajar = (e: PointerEvent) => {
      if (e.pointerType !== "mouse" || e.button !== 0) return;
      arrastrando = true;
      movio = false;
      x0 = e.clientX;
      s0 = el.scrollLeft;
      el.style.scrollSnapType = "none";
      el.classList.add("arrastrando");
    };
    const mover = (e: PointerEvent) => {
      if (!arrastrando) return;
      const dx = e.clientX - x0;
      if (Math.abs(dx) > 3) movio = true;
      el.scrollLeft = s0 - dx;
    };
    const soltar = () => {
      if (!arrastrando) return;
      arrastrando = false;
      el.classList.remove("arrastrando");
      const destino = el.scrollLeft;
      el.style.scrollSnapType = "";
      // Al volver el imán, el navegador acomoda la postal más cercana.
      el.scrollLeft = destino;
    };
    const click = (e: MouseEvent) => {
      if (movio) {
        e.preventDefault();
        e.stopPropagation();
        movio = false;
      }
    };
    el.addEventListener("pointerdown", bajar);
    addEventListener("pointermove", mover);
    addEventListener("pointerup", soltar);
    el.addEventListener("click", click, true);
    return () => {
      el.removeEventListener("scroll", medir);
      removeEventListener("resize", medir);
      el.removeEventListener("pointerdown", bajar);
      removeEventListener("pointermove", mover);
      removeEventListener("pointerup", soltar);
      el.removeEventListener("click", click, true);
    };
  }, []);

  const ir = (paso: number) => {
    const el = pista.current;
    if (!el) return;
    const items = Array.from(el.children) as HTMLElement[];
    const destino = items[Math.max(0, Math.min(items.length - 1, actual + paso))];
    if (!destino) return;
    const quieto = matchMedia("(prefers-reduced-motion: reduce)").matches;
    const inicio = parseFloat(getComputedStyle(el).scrollPaddingLeft) || 0;
    el.scrollTo({ left: destino.offsetLeft - inicio, behavior: quieto ? "auto" : "smooth" });
  };

  return (
    <div className="carrusel">
      <div className="carrusel-pista" ref={pista} role="region" aria-label={etiqueta} tabIndex={0} id="carruselPista">
        {children}
      </div>
      <div className="carrusel-control wrap">
        <span className="carrusel-linea" aria-hidden="true">
          <i style={{ transform: `scaleX(${Math.max(avance, 1 / total)})` }} />
        </span>
        <span className="carrusel-cuenta" aria-live="polite">
          {actual + 1} / {total}
        </span>
        <button type="button" className="carrusel-btn" onClick={() => ir(-1)} disabled={actual === 0} aria-label={anterior} aria-controls="carruselPista">
          <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M15 5l-7 7 7 7" /></svg>
        </button>
        <button type="button" className="carrusel-btn" onClick={() => ir(1)} disabled={actual === total - 1} aria-label={siguiente} aria-controls="carruselPista">
          <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M9 5l7 7-7 7" /></svg>
        </button>
      </div>
    </div>
  );
}
