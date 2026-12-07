import fs from "node:fs";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { Foto } from "@/components/Photo";
import { imagenes } from "@/content/images";
import { modoGuarda, referenciasDelManifiesto, revisarPaginas } from "./draft-guard-lib.mjs";

const html = `<html><body><picture data-foto="goulash" data-origen="referencia"><img></picture>
<picture data-foto="salon" data-origen="el-muro"><img></picture><p>[texto a escribir]</p>
<script>self.__next_f.push([1,"[\\"x\\"]"])</script><p>Hola</p></body></html>`;

describe("guarda de borradores", () => {
  it("lista las fotos de referencia y los textos de borrador visibles", () => {
    const r = revisarPaginas({ "/": html });
    expect(r.fotos).toEqual(["goulash"]);
    expect(r.textos).toEqual(["[texto a escribir]"]);
    expect(revisarPaginas({ "/": "<p>Demo del boceto</p>" }).textos.length).toBeGreaterThan(0);
  });
  it("bloquea en Vercel salvo ALLOW_DRAFT=1; local solo avisa", () => {
    expect(modoGuarda({ VERCEL_ENV: "production" })).toEqual({ estricta: true, permitido: false });
    expect(modoGuarda({ VERCEL_ENV: "production", ALLOW_DRAFT: "1" })).toEqual({ estricta: true, permitido: true });
    expect(modoGuarda({})).toEqual({ estricta: false, permitido: false });
    expect(modoGuarda({ VERCEL_ENV: "preview" }).estricta).toBe(true);
    expect(modoGuarda({ GUARDA_BORRADORES: "estricta" }).estricta).toBe(true);
    expect(modoGuarda({ VERCEL_ENV: "development" }).estricta).toBe(false);
  });
});

describe("guarda sobre el HTML real de <Foto>", () => {
  it("reporta solo las fotos de referencia", () => {
    const html = renderToStaticMarkup(
      createElement("main", null, createElement(Foto, { clave: "lentejas", idioma: "es", sizes: "100vw" }), createElement(Foto, { clave: "salon", idioma: "es", sizes: "100vw" })),
    );
    expect(revisarPaginas({ "/": html }).fotos).toEqual(["lentejas"]);
  });
});

describe("guarda sobre el manifiesto", () => {
  it("lista todas las fotos de referencia de src/content/images.ts, usadas o no", () => {
    const fuente = fs.readFileSync(new URL("../src/content/images.ts", import.meta.url), "utf8");
    const esperadas = Object.entries(imagenes).filter(([, i]) => i.origen === "referencia").map(([k]) => k).sort();
    expect(esperadas.length).toBeGreaterThan(0);
    expect(referenciasDelManifiesto(fuente)).toEqual(esperadas);
  });

  it("sin fotos de referencia no lista nada", () => {
    expect(referenciasDelManifiesto(`export const imagenes = {\n  salon: {\n    origen: "el-muro",\n  },\n};`)).toEqual([]);
  });
});
