import { Alegreya, Alegreya_SC, Alegreya_Sans, Caveat } from "next/font/google";

// next/font: woff2 propios, en subset latin, sin pedir nada a Google en el navegador (AD-17).
// Tipografía "La carta de la casa" (26/11/2026): la familia Alegreya, una serif con trazo de pluma
// emparentada con la carta impresa de El Muro y con su logo hecho a mano. Reemplaza a Instrument Serif
// (condensada, de revista) y Hanken Grotesk.
export const display = Alegreya({
  subsets: ["latin"],
  weight: ["400", "500"],
  style: ["normal", "italic"],
  variable: "--font-display",
  display: "swap",
});

export const body = Alegreya_Sans({
  subsets: ["latin"],
  weight: ["400", "500", "700"],
  style: ["normal", "italic"],
  variable: "--font-body",
  display: "swap",
});

// Versalitas para etiquetas (dónde, desde, horarios), como "25 años de historia" en la carta.
export const smallCaps = Alegreya_SC({
  subsets: ["latin"],
  weight: ["500"],
  variable: "--font-sc",
  display: "swap",
});

// Solo para la firma del manifiesto: no se precarga.
export const hand = Caveat({
  subsets: ["latin"],
  weight: ["500"],
  variable: "--font-hand",
  display: "swap",
  preload: false,
});

export const sources = `${display.variable} ${body.variable} ${smallCaps.variable} ${hand.variable}`;
