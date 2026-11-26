"use client";
// Marca en el índice de la carta la sección que se está leyendo.
import { useEffect } from "react";

export function IndiceActivo() {
  useEffect(() => {
    if (!("IntersectionObserver" in window)) return;
    const links = document.querySelectorAll<HTMLAnchorElement>("#cindex a");
    const obs = new IntersectionObserver(
      (entradas) => {
        for (const e of entradas) {
          if (!e.isIntersecting) continue;
          const n = (e.target as HTMLElement).dataset.n;
          links.forEach((a) => a.classList.toggle("active", a.dataset.n === n));
        }
      },
      { rootMargin: "-35% 0px -55% 0px" },
    );
    document.querySelectorAll(".cgroup").forEach((g) => obs.observe(g));
    return () => obs.disconnect();
  }, []);
  return null;
}
