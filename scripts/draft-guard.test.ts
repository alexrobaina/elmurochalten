import fs from "node:fs";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { Photo } from "@/components/Photo";
import { images } from "@/content/images";
import { guardMode, manifestReferencePhotos, checkPages } from "./draft-guard-lib.mjs";

const html = `<html><body><picture data-photo="goulash" data-origin="reference"><img></picture>
<picture data-photo="salon" data-origin="el-muro"><img></picture><p>[texto a escribir]</p>
<script>self.__next_f.push([1,"[\\"x\\"]"])</script><p>Hola</p></body></html>`;

describe("guarda de borradores", () => {
  it("lista las fotos de referencia y los textos de borrador visibles", () => {
    const r = checkPages({ "/": html });
    expect(r.photos).toEqual(["goulash"]);
    expect(r.texts).toEqual(["[texto a escribir]"]);
    expect(checkPages({ "/": "<p>Demo del boceto</p>" }).texts.length).toBeGreaterThan(0);
  });
  it("bloquea en Vercel salvo ALLOW_DRAFT=1; local solo avisa", () => {
    expect(guardMode({ VERCEL_ENV: "production" })).toEqual({ strict: true, allowed: false });
    expect(guardMode({ VERCEL_ENV: "production", ALLOW_DRAFT: "1" })).toEqual({ strict: true, allowed: true });
    expect(guardMode({})).toEqual({ strict: false, allowed: false });
    expect(guardMode({ VERCEL_ENV: "preview" }).strict).toBe(true);
    expect(guardMode({ GUARDA_BORRADORES: "estricta" }).strict).toBe(true);
    expect(guardMode({ VERCEL_ENV: "development" }).strict).toBe(false);
  });
});

describe("guarda sobre el HTML real de <Foto>", () => {
  it("reporta solo las fotos de referencia", () => {
    const html = renderToStaticMarkup(
      createElement("main", null, createElement(Photo, { photoKey: "lentejas", locale: "es", sizes: "100vw" }), createElement(Photo, { photoKey: "salon", locale: "es", sizes: "100vw" })),
    );
    expect(checkPages({ "/": html }).photos).toEqual(["lentejas"]);
  });
});

describe("guarda sobre el manifiesto", () => {
  it("lista todas las fotos de referencia de src/content/images.ts, usadas o no", () => {
    const source = fs.readFileSync(new URL("../src/content/images.ts", import.meta.url), "utf8");
    const expected = Object.entries(images).filter(([, i]) => i.origin === "reference").map(([k]) => k).sort();
    expect(expected.length).toBeGreaterThan(0);
    expect(manifestReferencePhotos(source)).toEqual(expected);
  });

  it("sin fotos de referencia no lista nada", () => {
    expect(manifestReferencePhotos(`export const images = {\n  salon: {\n    origin: "el-muro",\n  },\n};`)).toEqual([]);
  });
});
