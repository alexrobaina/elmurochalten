"use client";
// Hoja de acciones: diálogo modal que sube desde abajo (EXPERIENCE.md, Hoja de acciones). El foco va al título y
// queda atrapado adentro; se cierra con "Cerrar", Escape o tocando el fondo, y el foco vuelve al elemento que la
// abrió (por un id estable, porque el refresco puede haber vuelto a dibujar la pantalla). Un solo nivel: las
// vistas internas (Cambiar mesa, Editar, Cancelar) reemplazan el contenido.
import { useEffect, useId, useRef } from "react";
import { createPortal } from "react-dom";
import { usePanel } from "./PanelCliente";

const ENFOCABLES = 'a[href], button:not([disabled]), input:not([disabled]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])';

export function Hoja({
  titulo,
  subtitulo,
  onCerrar,
  volverA,
  vista,
  children,
}: {
  titulo: string;
  subtitulo?: React.ReactNode;
  onCerrar: () => void;
  /** id del elemento que recibe el foco al cerrar. */
  volverA?: string;
  /** Al cambiar de vista, el foco vuelve al título. */
  vista?: string;
  children: React.ReactNode;
}) {
  const id = useId();
  const ref = useRef<HTMLDivElement>(null);
  const tituloRef = useRef<HTMLHeadingElement>(null);
  const { hojaAbierta } = usePanel();
  const cerrar = useRef(onCerrar);
  useEffect(() => {
    cerrar.current = onCerrar;
  }, [onCerrar]);

  useEffect(() => {
    hojaAbierta(true);
    const app = document.getElementById("pn-app");
    app?.setAttribute("inert", "");
    const desplazamiento = document.documentElement.style.overflow;
    document.documentElement.style.overflow = "hidden";
    return () => {
      app?.removeAttribute("inert");
      document.documentElement.style.overflow = desplazamiento;
      hojaAbierta(false);
      if (volverA) requestAnimationFrame(() => document.getElementById(volverA)?.focus());
    };
  }, [hojaAbierta, volverA]);

  useEffect(() => {
    tituloRef.current?.focus();
  }, [vista]);

  const teclas = (e: React.KeyboardEvent) => {
    if (e.key === "Escape") {
      e.stopPropagation();
      cerrar.current();
      return;
    }
    if (e.key !== "Tab" || !ref.current) return;
    const lista = [...ref.current.querySelectorAll<HTMLElement>(ENFOCABLES)].filter((x) => x.offsetParent !== null);
    if (!lista.length) return;
    const primero = lista[0];
    const ultimo = lista[lista.length - 1];
    if (e.shiftKey && (document.activeElement === primero || document.activeElement === tituloRef.current)) {
      e.preventDefault();
      ultimo.focus();
    } else if (!e.shiftKey && document.activeElement === ultimo) {
      e.preventDefault();
      primero.focus();
    }
  };

  return createPortal(
    <div className="pn-hoja-capa" onKeyDown={teclas}>
      <div className="pn-hoja-fondo" onClick={() => cerrar.current()} aria-hidden="true" />
      <div className="pn-hoja" role="dialog" aria-modal="true" aria-labelledby={id} ref={ref}>
        <div className="pn-hoja-asa" aria-hidden="true" />
        <div className="pn-hoja-cabeza">
          <h2 id={id} ref={tituloRef} tabIndex={-1}>
            {titulo}
          </h2>
          <button type="button" className="pn-cerrar" onClick={() => cerrar.current()}>
            Cerrar
          </button>
        </div>
        {subtitulo}
        <div className="pn-hoja-cuerpo">{children}</div>
      </div>
    </div>,
    document.body,
  );
}
