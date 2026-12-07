"use client";
// Carrusel de postales: scroll horizontal nativo con imán (se arrastra con el dedo, el trackpad o el mouse),
// flechas, contador y línea de avance. Sin GSAP: funciona igual con prefers-reduced-motion.
import { Children, useEffect, useRef, useState, type ReactNode } from "react";

type Props = { children: ReactNode; label: string; previous: string; next: string };

export function Carousel({ children, label, previous, next }: Props) {
  const track = useRef<HTMLDivElement>(null);
  const [current, setCurrent] = useState(0);
  const [progress, setProgress] = useState(0);
  const total = Children.count(children);

  useEffect(() => {
    const el = track.current;
    if (!el) return;
    const items = () => Array.from(el.children) as HTMLElement[];
    const start = () => parseFloat(getComputedStyle(el).scrollPaddingLeft) || 0;
    const measure = () => {
      const x = el.scrollLeft + start();
      let i = 0;
      items().forEach((it, k) => {
        if (it.offsetLeft <= x + 8) i = k;
      });
      const max = el.scrollWidth - el.clientWidth;
      if (max > 0 && el.scrollLeft >= max - 4) i = items().length - 1;
      setCurrent(i);
      setProgress(max > 0 ? el.scrollLeft / max : 0);
    };
    measure();
    el.addEventListener("scroll", measure, { passive: true });
    addEventListener("resize", measure);

    // Arrastre con mouse: se apaga el imán mientras se arrastra y vuelve al soltar.
    let x0 = 0;
    let s0 = 0;
    let dragging = false;
    let moved = false;
    const lower = (e: PointerEvent) => {
      if (e.pointerType !== "mouse" || e.button !== 0) return;
      dragging = true;
      moved = false;
      x0 = e.clientX;
      s0 = el.scrollLeft;
      el.style.scrollSnapType = "none";
      el.classList.add("arrastrando");
    };
    const move = (e: PointerEvent) => {
      if (!dragging) return;
      const dx = e.clientX - x0;
      if (Math.abs(dx) > 3) moved = true;
      el.scrollLeft = s0 - dx;
    };
    const release = () => {
      if (!dragging) return;
      dragging = false;
      el.classList.remove("arrastrando");
      const destination = el.scrollLeft;
      el.style.scrollSnapType = "";
      // Al volver el imán, el navegador acomoda la postal más cercana.
      el.scrollLeft = destination;
    };
    const click = (e: MouseEvent) => {
      if (moved) {
        e.preventDefault();
        e.stopPropagation();
        moved = false;
      }
    };
    el.addEventListener("pointerdown", lower);
    addEventListener("pointermove", move);
    addEventListener("pointerup", release);
    el.addEventListener("click", click, true);
    return () => {
      el.removeEventListener("scroll", measure);
      removeEventListener("resize", measure);
      el.removeEventListener("pointerdown", lower);
      removeEventListener("pointermove", move);
      removeEventListener("pointerup", release);
      el.removeEventListener("click", click, true);
    };
  }, []);

  const go = (passed: number) => {
    const el = track.current;
    if (!el) return;
    const items = Array.from(el.children) as HTMLElement[];
    const destination = items[Math.max(0, Math.min(items.length - 1, current + passed))];
    if (!destination) return;
    const still = matchMedia("(prefers-reduced-motion: reduce)").matches;
    const start = parseFloat(getComputedStyle(el).scrollPaddingLeft) || 0;
    el.scrollTo({ left: destination.offsetLeft - start, behavior: still ? "auto" : "smooth" });
  };

  return (
    <div className="carrusel">
      <div className="carrusel-pista" ref={track} role="region" aria-label={label} tabIndex={0} id="carruselPista">
        {children}
      </div>
      <div className="carrusel-control wrap">
        <span className="carrusel-linea" aria-hidden="true">
          <i style={{ transform: `scaleX(${Math.max(progress, 1 / total)})` }} />
        </span>
        <span className="carrusel-cuenta" aria-live="polite">
          {current + 1} / {total}
        </span>
        <button type="button" className="carrusel-btn" onClick={() => go(-1)} disabled={current === 0} aria-label={previous} aria-controls="carruselPista">
          <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M15 5l-7 7 7 7" /></svg>
        </button>
        <button type="button" className="carrusel-btn" onClick={() => go(1)} disabled={current === total - 1} aria-label={next} aria-controls="carruselPista">
          <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M9 5l7 7-7 7" /></svg>
        </button>
      </div>
    </div>
  );
}
