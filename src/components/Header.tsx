"use client";
// Barra superior, menú en pantalla completa (popover: abre y cierra aun sin JS) y botón flotante de reservas.
import { useEffect, useRef, useState } from "react";
import { enfasis } from "@/lib/emphasis";
import { Arco } from "./Logo";

type Props = {
  idioma: "es" | "en" | "fr";
  t: Record<
    "brand.aria" | "nav.aria" | "nav.dia" | "nav.carta" | "nav.lugar" | "nav.reservar" | "cta.mesa" | "lang.aria" | "menu.abrir" | "menu.cerrar" | "ov.dia" | "ov.res",
    string
  >;
  idiomas: React.ReactNode;
};

export function Encabezado({ t, idiomas }: Props) {
  const nav = useRef<HTMLElement>(null);
  const fab = useRef<HTMLAnchorElement>(null);
  const menu = useRef<HTMLDivElement>(null);
  const [abierto, setAbierto] = useState(false);

  useEffect(() => {
    let ultimo = 0;
    const alScroll = () => {
      const y = scrollY;
      const h = innerHeight;
      const open = document.documentElement.classList.contains("menu-open");
      nav.current?.classList.toggle("solid", y > h * 0.6);
      nav.current?.classList.toggle("hide", y > ultimo && y > h * 0.9 && !open);
      const r = document.getElementById("reservar")?.getBoundingClientRect();
      fab.current?.classList.toggle("on", y > h * 0.8 && !(r && r.top < h && r.bottom > 0));
      ultimo = y;
    };
    alScroll();
    addEventListener("scroll", alScroll, { passive: true });
    return () => removeEventListener("scroll", alScroll);
  }, []);

  useEffect(() => {
    const m = menu.current;
    if (!m) return;
    const alCambiar = (e: Event) => {
      const open = (e as ToggleEvent).newState === "open";
      setAbierto(open);
      document.documentElement.classList.toggle("menu-open", open);
    };
    const alClick = (e: MouseEvent) => {
      if ((e.target as Element).closest("a")) m.hidePopover?.();
    };
    m.addEventListener("toggle", alCambiar);
    m.addEventListener("click", alClick);
    return () => {
      m.removeEventListener("toggle", alCambiar);
      m.removeEventListener("click", alClick);
    };
  }, []);

  return (
    <>
      <header className="nav" id="nav" ref={nav}>
        <div className="wrap nav-in">
          <a className="brand" href="#top" aria-label={t["brand.aria"]}>
            <Arco />
            <b>el Muro</b>
          </a>
          <nav className="links" aria-label={t["nav.aria"]}>
            <a href="#dia">{t["nav.dia"]}</a>
            <a href="#carta">{t["nav.carta"]}</a>
            <a href="#lugar">{t["nav.lugar"]}</a>
            <a href="#reservar">{t["nav.reservar"]}</a>
          </nav>
          <div className="nav-right">
            {idiomas}
            <a className="btn btn-amber" href="#reservar" data-cursor="↓">
              <span>{t["cta.mesa"]}</span>
            </a>
            <button className="menu-btn" type="button" popoverTarget="menu" aria-label={t["menu.abrir"]} aria-expanded={abierto}>
              <i />
              <i />
            </button>
          </div>
        </div>
      </header>
      <div className="overlay" id="menu" popover="auto" ref={menu}>
        <button className="menu-btn" type="button" popoverTarget="menu" popoverTargetAction="hide" aria-label={t["menu.cerrar"]}>
          <i />
          <i />
        </button>
        <a href="#dia">{enfasis(t["ov.dia"])}</a>
        <a href="#carta">{t["nav.carta"]}</a>
        <a href="#lugar">{t["nav.lugar"]}</a>
        <a href="#reservar">{enfasis(t["ov.res"])}</a>
        {idiomas}
      </div>
      <a className="btn btn-amber fab" id="fab" href="#reservar" ref={fab}>
        {t["nav.reservar"]}
      </a>
    </>
  );
}
