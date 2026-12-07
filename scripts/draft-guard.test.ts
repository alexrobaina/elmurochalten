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

describe("draft guard", () => {
  it("lists reference photos and visible draft texts", () => {
    const r = checkPages({ "/": html });
    expect(r.photos).toEqual(["goulash"]);
    expect(r.texts).toEqual(["[texto a escribir]"]);
    expect(checkPages({ "/": "<p>Demo del boceto</p>" }).texts.length).toBeGreaterThan(0);
  });
  it("blocks on Vercel unless ALLOW_DRAFT=1; local only warns", () => {
    expect(guardMode({ VERCEL_ENV: "production" })).toEqual({ strict: true, allowed: false });
    expect(guardMode({ VERCEL_ENV: "production", ALLOW_DRAFT: "1" })).toEqual({ strict: true, allowed: true });
    expect(guardMode({})).toEqual({ strict: false, allowed: false });
    expect(guardMode({ VERCEL_ENV: "preview" }).strict).toBe(true);
    expect(guardMode({ GUARDA_BORRADORES: "estricta" }).strict).toBe(true);
    expect(guardMode({ VERCEL_ENV: "development" }).strict).toBe(false);
  });
});

describe("guard on the real <Photo> HTML", () => {
  it("reports only reference photos", () => {
    const html = renderToStaticMarkup(
      createElement("main", null, createElement(Photo, { photoKey: "lentejas", locale: "es", sizes: "100vw" }), createElement(Photo, { photoKey: "salon", locale: "es", sizes: "100vw" })),
    );
    expect(checkPages({ "/": html }).photos).toEqual(["lentejas"]);
  });
});

describe("guard on the manifest", () => {
  it("lists every reference photo in src/content/images.ts, used or not", () => {
    const source = fs.readFileSync(new URL("../src/content/images.ts", import.meta.url), "utf8");
    const expected = Object.entries(images).filter(([, i]) => i.origin === "reference").map(([k]) => k).sort();
    expect(expected.length).toBeGreaterThan(0);
    expect(manifestReferencePhotos(source)).toEqual(expected);
  });

  it("lists nothing when there are no reference photos", () => {
    expect(manifestReferencePhotos(`export const images = {\n  salon: {\n    origin: "el-muro",\n  },\n};`)).toEqual([]);
  });
});
