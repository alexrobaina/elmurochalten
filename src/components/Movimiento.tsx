"use client";
// Movimiento del boceto (GSAP + ScrollTrigger + Lenis), cargado después del contenido (AD-17).
// Con prefers-reduced-motion o Save-Data no se carga nada y el sitio queda quieto.
// Activa html.motion (un día en horizontal), html.peek-on (vista previa de la carta) y html.has-cursor.
import { useEffect } from "react";

type Gsap = typeof import("gsap").gsap;
type ST = typeof import("gsap/ScrollTrigger").ScrollTrigger;

export function Movimiento({ verLabel }: { verLabel: string }) {
  useEffect(() => {
    const reduce = matchMedia("(prefers-reduced-motion: reduce)").matches;
    const saveData = (navigator as Navigator & { connection?: { saveData?: boolean } }).connection?.saveData;
    if (reduce || saveData) return;

    let limpiar: (() => void) | undefined;
    let cancelado = false;
    const arrancar = async () => {
      const [{ gsap }, { ScrollTrigger }, { default: Lenis }] = await Promise.all([
        import("gsap"),
        import("gsap/ScrollTrigger"),
        import("lenis"),
      ]);
      if (cancelado) return;
      limpiar = montar(gsap, ScrollTrigger, Lenis, verLabel);
    };
    // Después de la carga y en un momento libre: el contenido manda.
    const ric = (window as Window & { requestIdleCallback?: (cb: () => void, o?: { timeout: number }) => number }).requestIdleCallback;
    const programar = () => (ric ? ric(() => void arrancar(), { timeout: 1200 }) : setTimeout(() => void arrancar(), 200));
    if (document.readyState === "complete") programar();
    else addEventListener("load", programar, { once: true });
    return () => {
      cancelado = true;
      removeEventListener("load", programar);
      limpiar?.();
    };
  }, [verLabel]);
  return null;
}

function montar(G: Gsap, ST: ST, Lenis: typeof import("lenis").default, verLabel: string) {
  G.registerPlugin(ST);
  const root = document.documentElement;
  const fine = matchMedia("(pointer: fine)").matches;
  const $ = <E extends Element = HTMLElement>(s: string) => document.querySelector<E>(s);
  const $$ = <E extends Element = HTMLElement>(s: string) => Array.from(document.querySelectorAll<E>(s));
  const quitar: (() => void)[] = [];
  const on = <K extends keyof WindowEventMap>(el: Window | Document | Element, ev: K | string, fn: (e: never) => void, o?: AddEventListenerOptions) => {
    el.addEventListener(ev, fn as EventListener, o);
    quitar.push(() => el.removeEventListener(ev, fn as EventListener));
  };

  root.classList.add("motion");
  const ctx = G.context(() => {});
  const mm = G.matchMedia();

  // Scroll suave (solo con mouse o trackpad).
  let lenis: InstanceType<typeof Lenis> | null = null;
  if (fine) {
    lenis = new Lenis({ lerp: 0.085, wheelMultiplier: 0.95 });
    lenis.on("scroll", ST.update);
    const tick = (time: number) => lenis?.raf(time * 1000);
    G.ticker.add(tick);
    G.ticker.lagSmoothing(0);
    quitar.push(() => G.ticker.remove(tick));
    on(document, "click", (e: MouseEvent) => {
      const a = (e.target as Element).closest('a[href^="#"]');
      if (!a) return;
      const id = a.getAttribute("href")!;
      const el = id.length > 1 ? document.querySelector(id) : document.body;
      if (el) {
        e.preventDefault();
        lenis?.scrollTo(el as HTMLElement, { offset: 0, duration: 1.6 });
        history.replaceState(null, "", id.length > 1 ? id : location.pathname);
        // El foco va al destino, como en un salto normal (link "saltar al contenido", navegación con teclado).
        if (el instanceof HTMLElement && el !== document.body) {
          if (el.tabIndex < 0 && !el.hasAttribute("tabindex")) el.setAttribute("tabindex", "-1");
          el.focus({ preventScroll: true });
        }
      }
    });
  }

  ctx.add(() => {
    // Portada: el cuadro se encoge en una tarjeta redondeada.
    G.fromTo("#heroFrame", { clipPath: "inset(0% 0% 0% 0% round 0px)" }, { clipPath: "inset(7% 4% 0% 4% round 36px)", ease: "none", scrollTrigger: { trigger: "#hero", start: "top top", end: "bottom top", scrub: true } });
    G.to("#heroImg", { yPercent: 14, scale: 1.08, ease: "none", scrollTrigger: { trigger: "#hero", start: "top top", end: "bottom top", scrub: true } });
    G.to(".hero-content", { yPercent: -30, autoAlpha: 0, ease: "none", scrollTrigger: { trigger: "#hero", start: "30% top", end: "bottom top", scrub: true } });
    if (fine) {
      const mx = G.quickTo("#heroMove", "x", { duration: 1.2, ease: "power3" });
      const my = G.quickTo("#heroMove", "y", { duration: 1.2, ease: "power3" });
      const hero = $("#hero");
      if (hero) on(hero, "mousemove", (e: MouseEvent) => { mx((e.clientX / innerWidth - 0.5) * -26); my((e.clientY / innerHeight - 0.5) * -18); });
    }

    // Manifiesto: las palabras se encienden y las fotos se abren al leer.
    const tl = G.timeline({ scrollTrigger: { trigger: "#mtext", start: "top 80%", end: "bottom 40%", scrub: true } });
    tl.fromTo("#mtext .mw", { opacity: 0.14 }, { opacity: 1, stagger: 0.1, ease: "none" }, 0);
    tl.fromTo("#mtext .pill", { width: 0 }, { width: "1.9em", stagger: 0.6, ease: "power2.out", duration: 1 }, 0);

    // Un día: horizontal en escritorio, con el sol que cruza.
    mm.add("(min-width: 901px)", () => {
      const track = $("#dayTrack")!;
      const orb = $("#orb")!;
      const prog = $("#dayProgress")!;
      const bar = $("#dayProgress i")!;
      orb.style.display = "block";
      prog.style.display = "block";
      const dist = () => track.scrollWidth - innerWidth;
      const orbColor = G.utils.interpolate(["#F6D2A6", "#FFF1D6", "#F2A35E", "#E8E4D6"]);
      const h = G.to(track, {
        x: () => -dist(),
        ease: "none",
        scrollTrigger: {
          trigger: "#dia",
          pin: true,
          scrub: 1,
          end: () => "+=" + dist(),
          invalidateOnRefresh: true,
          onUpdate: (self) => {
            const p = self.progress;
            G.set(orb, { left: 34 + 58 * p + "%", top: 14 - Math.sin(p * Math.PI) * 7 + "%", backgroundColor: orbColor(p), boxShadow: "0 0 70px 24px " + (p > 0.8 ? "rgba(232,228,214,.25)" : "rgba(246,190,130,.35)") });
            G.set(bar, { scaleX: p });
          },
        },
      });
      $$(".panel").forEach((pnl, k) => {
        G.fromTo(pnl.querySelector(".pmedia img"), { xPercent: -6 }, { xPercent: 6, ease: "none", scrollTrigger: { trigger: pnl, containerAnimation: h, start: "left right", end: "right left", scrub: true } });
        if (k === 0) return;
        G.from(pnl.querySelectorAll(".ptime, .plabel, h3, .pcopy p"), { y: 60, autoAlpha: 0, stagger: 0.08, ease: "expo.out", duration: 1.2, scrollTrigger: { trigger: pnl, containerAnimation: h, start: "left 65%", toggleActions: "play none none reverse" } });
      });
      return () => {
        orb.style.display = "none";
        prog.style.display = "none";
      };
    });
    mm.add("(max-width: 900px)", () => {
      $$(".panel").forEach((pnl) => {
        G.from(pnl.querySelectorAll(".ptime, h3, .pmedia"), { y: 50, autoAlpha: 0, stagger: 0.1, duration: 1.1, ease: "expo.out", scrollTrigger: { trigger: pnl, start: "top 75%" } });
      });
    });

    // Carta.
    G.from(".carta-top h2", { yPercent: 40, autoAlpha: 0, duration: 1.4, ease: "expo.out", scrollTrigger: { trigger: ".carta", start: "top 75%" } });
    ST.batch(".dish", { start: "top 92%", once: true, onEnter: (els) => { G.from(els, { y: 30, autoAlpha: 0, stagger: 0.05, duration: 0.9, ease: "expo.out", overwrite: true }); } });

    // Plato de la casa.
    if ($("#feature")) {
      G.fromTo("#featureImg", { scale: 1.3 }, { scale: 1, ease: "none", scrollTrigger: { trigger: "#feature", start: "top bottom", end: "bottom top", scrub: true } });
      G.from("#featureTitle", { yPercent: 50, autoAlpha: 0, duration: 1.5, ease: "expo.out", scrollTrigger: { trigger: "#feature", start: "top 45%" } });
    }

    // El lugar: el arco se abre a pantalla completa.
    const ptl = G.timeline({ scrollTrigger: { trigger: "#placePin", start: "top top", end: "+=110%", pin: true, scrub: 1 } });
    ptl.fromTo("#arch", { clipPath: "inset(14% 34% 0% 34% round 600px 600px 0px 0px)" }, { clipPath: "inset(0% 0% 0% 0% round 0px 0px 0px 0px)", ease: "power2.inOut" }, 0)
      .fromTo("#arch img", { scale: 1.25 }, { scale: 1, ease: "power2.inOut" }, 0)
      .fromTo(".place-words span", { y: 0, autoAlpha: 0.9 }, { y: -80, autoAlpha: 0, stagger: 0.05 }, 0)
      .from(".place-title", { y: 60, autoAlpha: 0, ease: "power2.out", duration: 0.5 }, 0.45);
    $$(".countup").forEach((el) => {
      const o = { v: 0 };
      G.to(o, { v: Number(el.dataset.to), duration: 1.8, ease: "power2.out", scrollTrigger: { trigger: el, start: "top 85%" }, onUpdate: () => { el.textContent = String(Math.round(o.v)); } });
    });

    // Montaña.
    G.fromTo("#bigMarquee", { xPercent: 0 }, { xPercent: -45, ease: "none", scrollTrigger: { trigger: "#mountain", start: "top bottom", end: "bottom top", scrub: true } });
    G.fromTo("#mountainImg", { yPercent: -8 }, { yPercent: 8, ease: "none", scrollTrigger: { trigger: "#mountain", start: "top bottom", end: "bottom top", scrub: true } });

    // Reservas y pie.
    G.from(".res-title", { yPercent: 30, autoAlpha: 0, duration: 1.4, ease: "expo.out", scrollTrigger: { trigger: "#reservar", start: "top 70%" } });
    G.from("#widget", { y: 80, autoAlpha: 0, rotate: 2, duration: 1.4, ease: "expo.out", scrollTrigger: { trigger: "#reservar", start: "top 60%" } });
    G.from("#footWord .ch", { yPercent: 100, stagger: 0.06, duration: 1.4, ease: "expo.out", scrollTrigger: { trigger: "#footWord", start: "top 95%" } });
  });

  // Cursor, vista previa de los platos y botones magnéticos (solo con mouse).
  if (fine) {
    root.classList.add("has-cursor", "peek-on");
    const cursor = document.createElement("div");
    cursor.className = "cursor";
    cursor.setAttribute("aria-hidden", "true");
    const label = document.createElement("span");
    cursor.append(label);
    document.body.append(cursor);
    quitar.push(() => cursor.remove());
    const cx = G.quickTo(cursor, "x", { duration: 0.25, ease: "power3" });
    const cy = G.quickTo(cursor, "y", { duration: 0.25, ease: "power3" });
    const peek = $("#peek");
    const peekImg = $<HTMLImageElement>("#peekImg");
    const peekRef = $("#peekRef");
    const px = peek ? G.quickTo(peek, "x", { duration: 0.6, ease: "power3" }) : null;
    const py = peek ? G.quickTo(peek, "y", { duration: 0.6, ease: "power3" }) : null;
    if (peek) G.set(peek, { scale: 0.85 });
    let oculto = false;
    const ocultarCursor = (h: boolean) => { oculto = h; G.to(cursor, { scale: h ? 0 : 1, duration: 0.3 }); };
    on(window, "mousemove", (e: MouseEvent) => { cx(e.clientX); cy(e.clientY); px?.(e.clientX); py?.(e.clientY); }, { passive: true });
    on(document, "mouseover", (e: MouseEvent) => {
      const el = (e.target as Element).closest<HTMLElement>("[data-cursor], .pmedia, .arch, .feature");
      if (el && !oculto) { cursor.classList.add("big"); label.textContent = el.dataset.cursor || verLabel; }
      else cursor.classList.remove("big");
    });
    $$(".dish.has-photo").forEach((d) => {
      on(d, "mouseenter", () => {
        if (!peek || !peekImg) return;
        const src = d.dataset.img!;
        if (peekImg.getAttribute("src") !== src) peekImg.setAttribute("src", src);
        if (peekRef) peekRef.hidden = d.dataset.origen !== "referencia";
        G.to(peek, { autoAlpha: 1, scale: 1, rotate: Math.random() * 6 - 3, duration: 0.5, ease: "power3.out", overwrite: "auto" });
        ocultarCursor(true);
      });
      on(d, "mouseleave", () => {
        if (peek) G.to(peek, { autoAlpha: 0, scale: 0.85, duration: 0.35, ease: "power2.out", overwrite: "auto" });
        ocultarCursor(false);
      });
    });
    $$(".btn").forEach((b) => {
      on(b, "mousemove", (e: MouseEvent) => { const r = b.getBoundingClientRect(); G.to(b, { x: (e.clientX - r.left - r.width / 2) * 0.25, y: (e.clientY - r.top - r.height / 2) * 0.35, duration: 0.6, ease: "power3" }); });
      on(b, "mouseleave", () => { G.to(b, { x: 0, y: 0, duration: 0.8, ease: "elastic.out(1, .4)" }); });
    });
  }

  // Las fotos lazy cambian alturas: recalcular al cargar.
  let espera: ReturnType<typeof setTimeout> | undefined;
  const refrescar = () => {
    clearTimeout(espera);
    espera = setTimeout(() => ST.refresh(), 150);
  };
  $$<HTMLImageElement>("img[loading=lazy]").forEach((img) => { if (!img.complete) on(img, "load", refrescar, { once: true }); });
  ST.refresh();

  return () => {
    clearTimeout(espera);
    quitar.forEach((f) => f());
    mm.revert();
    ctx.revert();
    ST.getAll().forEach((t) => t.kill());
    lenis?.destroy();
    root.classList.remove("motion", "has-cursor", "peek-on");
  };
}
