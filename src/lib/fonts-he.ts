import { Assistant, Frank_Ruhl_Libre } from "next/font/google";

// Hebrew (AD-9, AD-17): only the /he layout imports this file, so no other page downloads or preloads these fonts.
// Alegreya has no Hebrew: Frank Ruhl Libre (a book serif, close to Alegreya's pen stroke) for titles and Assistant for
// text. Self-hosted woff2 by next/font; the Hebrew subset is preloaded on /he only.
export const hebrewDisplay = Frank_Ruhl_Libre({
  subsets: ["hebrew"],
  weight: ["400", "500"],
  variable: "--font-he-display",
  display: "swap",
});

export const hebrewBody = Assistant({
  subsets: ["hebrew"],
  weight: ["400", "500", "700"],
  variable: "--font-he-body",
  display: "swap",
});

export const hebrewFontVariables = `${hebrewDisplay.variable} ${hebrewBody.variable}`;
