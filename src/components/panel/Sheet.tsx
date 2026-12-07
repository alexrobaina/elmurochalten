"use client";
// Action sheet: modal dialog that slides up from the bottom (EXPERIENCE.md, Hoja de acciones). Focus goes to the
// title and stays trapped inside; it closes with "Cerrar", Escape or a tap on the backdrop, and focus returns to
// the element that opened it (by a stable id, since the refresh may have redrawn the screen). One level only: the
// inner views (Cambiar mesa, Editar, Cancelar) replace the content.
import { useEffect, useId, useRef } from "react";
import { createPortal } from "react-dom";
import { usePanel } from "./PanelClient";

const FOCUSABLE = 'a[href], button:not([disabled]), input:not([disabled]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])';

export function Sheet({
  title,
  subtitle,
  onClose,
  backTo,
  view,
  children,
}: {
  title: string;
  subtitle?: React.ReactNode;
  onClose: () => void;
  /** id of the element that gets focus on close. */
  backTo?: string;
  /** On view change, focus returns to the title. */
  view?: string;
  children: React.ReactNode;
}) {
  const id = useId();
  const ref = useRef<HTMLDivElement>(null);
  const titleRef = useRef<HTMLHeadingElement>(null);
  const { openSheet } = usePanel();
  const close = useRef(onClose);
  useEffect(() => {
    close.current = onClose;
  }, [onClose]);

  useEffect(() => {
    openSheet(true);
    const app = document.getElementById("pn-app");
    app?.setAttribute("inert", "");
    const scroll = document.documentElement.style.overflow;
    document.documentElement.style.overflow = "hidden";
    return () => {
      app?.removeAttribute("inert");
      document.documentElement.style.overflow = scroll;
      openSheet(false);
      if (backTo) requestAnimationFrame(() => document.getElementById(backTo)?.focus());
    };
  }, [openSheet, backTo]);

  useEffect(() => {
    titleRef.current?.focus();
  }, [view]);

  const keys = (e: React.KeyboardEvent) => {
    if (e.key === "Escape") {
      e.stopPropagation();
      close.current();
      return;
    }
    if (e.key !== "Tab" || !ref.current) return;
    const list = [...ref.current.querySelectorAll<HTMLElement>(FOCUSABLE)].filter((x) => x.offsetParent !== null);
    if (!list.length) return;
    const first = list[0];
    const last = list[list.length - 1];
    if (e.shiftKey && (document.activeElement === first || document.activeElement === titleRef.current)) {
      e.preventDefault();
      last.focus();
    } else if (!e.shiftKey && document.activeElement === last) {
      e.preventDefault();
      first.focus();
    }
  };

  return createPortal(
    <div className="pn-sheet-layer" onKeyDown={keys}>
      <div className="pn-sheet-backdrop" onClick={() => close.current()} aria-hidden="true" />
      <div className="pn-sheet" role="dialog" aria-modal="true" aria-labelledby={id} ref={ref}>
        <div className="pn-sheet-handle" aria-hidden="true" />
        <div className="pn-sheet-head">
          <h2 id={id} ref={titleRef} tabIndex={-1}>
            {title}
          </h2>
          <button type="button" className="pn-close" onClick={() => close.current()}>
            Cerrar
          </button>
        </div>
        {subtitle}
        <div className="pn-sheet-body">{children}</div>
      </div>
    </div>,
    document.body,
  );
}
