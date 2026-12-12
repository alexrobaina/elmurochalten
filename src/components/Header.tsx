"use client";
// Top bar, full-screen menu (popover: opens and closes even without JS) and floating booking button.
import { useEffect, useRef, useState } from "react";
import { emphasis } from "@/lib/emphasis";
import type { Locale } from "@/lib/i18n";
import { Arch } from "./Logo";

type Props = {
  locale: Locale;
  /** The menu page (/carta…): "La carta" goes straight there. */
  menuHref: string;
  t: Record<
    "brand.aria" | "nav.aria" | "nav.dia" | "nav.carta" | "nav.lugar" | "nav.reservar" | "cta.mesa" | "lang.aria" | "menu.abrir" | "menu.cerrar" | "ov.dia" | "ov.res",
    string
  >;
  /** The top bar's language switcher (a drop-down with more than three languages). */
  locales: React.ReactNode;
  /** The full-screen menu's (every language in sight). */
  localesMenu: React.ReactNode;
};

export function Header({ t, menuHref, locales, localesMenu }: Props) {
  const nav = useRef<HTMLElement>(null);
  const fab = useRef<HTMLAnchorElement>(null);
  const menu = useRef<HTMLDivElement>(null);
  const [isOpen, setOpen] = useState(false);

  useEffect(() => {
    let last = 0;
    const handleScroll = () => {
      const y = scrollY;
      const h = innerHeight;
      const open = document.documentElement.classList.contains("menu-open");
      nav.current?.classList.toggle("solid", y > h * 0.6);
      nav.current?.classList.toggle("hide", y > last && y > h * 0.9 && !open);
      const r = document.getElementById("reservar")?.getBoundingClientRect();
      fab.current?.classList.toggle("on", y > h * 0.8 && !(r && r.top < h && r.bottom > 0));
      last = y;
    };
    handleScroll();
    addEventListener("scroll", handleScroll, { passive: true });
    return () => removeEventListener("scroll", handleScroll);
  }, []);

  // The language drop-down (<details>) closes on a click outside it or on Escape, like any menu; Escape gives the
  // focus back to its button.
  useEffect(() => {
    const close = (e: Event) => {
      for (const d of document.querySelectorAll<HTMLDetailsElement>("details.lang-menu[open]")) {
        if (e instanceof KeyboardEvent) {
          if (e.key !== "Escape") continue;
          d.open = false;
          d.querySelector("summary")?.focus();
        } else if (!d.contains(e.target as Node)) d.open = false;
      }
    };
    document.addEventListener("click", close);
    document.addEventListener("keydown", close);
    return () => {
      document.removeEventListener("click", close);
      document.removeEventListener("keydown", close);
    };
  }, []);

  useEffect(() => {
    const m = menu.current;
    if (!m) return;
    const handleChange = (e: Event) => {
      const open = (e as ToggleEvent).newState === "open";
      setOpen(open);
      document.documentElement.classList.toggle("menu-open", open);
    };
    const handleClick = (e: MouseEvent) => {
      if ((e.target as Element).closest("a")) m.hidePopover?.();
    };
    m.addEventListener("toggle", handleChange);
    m.addEventListener("click", handleClick);
    return () => {
      m.removeEventListener("toggle", handleChange);
      m.removeEventListener("click", handleClick);
    };
  }, []);

  return (
    <>
      <header className="nav" id="nav" ref={nav}>
        <div className="wrap nav-in">
          <a className="brand" href="#top" aria-label={t["brand.aria"]}>
            <Arch />
            <b>el Muro</b>
          </a>
          <nav className="links" aria-label={t["nav.aria"]}>
            <a href="#lugar">{t["nav.lugar"]}</a>
            <a href="#dia">{t["nav.dia"]}</a>
            <a href={menuHref}>{t["nav.carta"]}</a>
            <a href="#reservar">{t["nav.reservar"]}</a>
          </nav>
          <div className="nav-right">
            {locales}
            <a className="btn btn-amber" href="#reservar" data-cursor="↓">
              <span>{t["cta.mesa"]}</span>
            </a>
            <button className="menu-btn" type="button" popoverTarget="menu" aria-label={t["menu.abrir"]} aria-expanded={isOpen}>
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
        <a href="#lugar">{t["nav.lugar"]}</a>
        <a href="#dia">{emphasis(t["ov.dia"])}</a>
        <a href={menuHref}>{t["nav.carta"]}</a>
        <a href="#reservar">{emphasis(t["ov.res"])}</a>
        {localesMenu}
      </div>
      <a className="btn btn-amber fab" id="fab" href="#reservar" ref={fab}>
        {t["nav.reservar"]}
      </a>
    </>
  );
}
