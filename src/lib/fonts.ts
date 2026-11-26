import { Caveat, Hanken_Grotesk, Instrument_Serif } from "next/font/google";

// next/font: woff2 propios, en subset latin, sin pedir nada a Google en el navegador (AD-17).
export const display = Instrument_Serif({
  subsets: ["latin"],
  weight: "400",
  style: ["normal", "italic"],
  variable: "--font-display",
  display: "swap",
});

export const body = Hanken_Grotesk({
  subsets: ["latin"],
  weight: ["400", "500", "600", "700"],
  variable: "--font-body",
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

export const fuentes = `${display.variable} ${body.variable} ${hand.variable}`;
