import { Alegreya, Alegreya_SC, Alegreya_Sans, Caveat } from "next/font/google";

// next/font: self-hosted woff2, no requests to Google from the browser (AD-17). Only the latin subset is preloaded; the
// Cyrillic one (Alegreya covers Russian, AD-9) ships in the same @font-face rules with its unicode-range, so the browser
// downloads it only on a page with Cyrillic text (/ru). Chinese uses the system fonts and Hebrew its own (fonts-he.ts).
// "La carta de la casa" typography (26/11/2026): the Alegreya family, a pen-stroke serif
// related to El Muro's printed menu and its hand-drawn logo. Replaces Instrument Serif
// (condensed, magazine-like) and Hanken Grotesk.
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

// Small caps for labels (where, since, hours), like "25 años de historia" on the menu.
export const smallCaps = Alegreya_SC({
  subsets: ["latin"],
  weight: ["500"],
  variable: "--font-sc",
  display: "swap",
});

// Only for the manifesto signature: not preloaded.
export const hand = Caveat({
  subsets: ["latin"],
  weight: ["500"],
  variable: "--font-hand",
  display: "swap",
  preload: false,
});

export const fontVariables = `${display.variable} ${body.variable} ${smallCaps.variable} ${hand.variable}`;
