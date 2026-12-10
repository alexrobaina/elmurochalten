import fs from "node:fs";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { Photo } from "@/components/Photo";
import { images } from "@/content/images";
import os from "node:os";
import path from "node:path";
import { guardMode, manifestReferencePhotos, checkPages, findPageFile, dictionaryDrafts, editableKeys, isNotFoundPage } from "./draft-guard-lib.mjs";
import { TEXT_GROUPS } from "@/content/editable-texts";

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

describe("guard on the dictionaries (every locale, also the ones switched off, AD-9)", () => {
  it("finds drafts in entries only, not in comments; skips the keys editable from Textos", () => {
    const source = `// Texts in [brackets] are drafts\nexport const de = {\n  "m.note": "[Text zum gemeinsamen Schreiben]",\n  "w.x": "[Entwurf]",\n  "x": "Hallo \\"Welt\\"",\n  "meta.d":\n    "Demo",\n};`;
    expect(dictionaryDrafts(source)).toEqual(["[Text zum gemeinsamen Schreiben]", "[Entwurf]", "…Demo…"]);
    expect(dictionaryDrafts(source, new Set(["m.note"]))).toEqual(["[Entwurf]", "…Demo…"]);
  });

  it("editable keys come from src/content/editable-texts.ts", () => {
    const keys = editableKeys(fs.readFileSync(new URL("../src/content/editable-texts.ts", import.meta.url), "utf8"));
    expect([...keys].sort()).toEqual(TEXT_GROUPS.flatMap((g) => g.keys.map((k) => k.key)).sort());
  });

  it("the real dictionaries: no drafts outside the Textos-editable keys", () => {
    const skip = editableKeys(fs.readFileSync(new URL("../src/content/editable-texts.ts", import.meta.url), "utf8"));
    const dir = new URL("../src/content/translations/", import.meta.url);
    const files = [new URL("../src/content/dictionaries.ts", import.meta.url), ...fs.readdirSync(dir).map((f) => new URL(f, dir))];
    for (const f of files) expect(dictionaryDrafts(fs.readFileSync(f, "utf8"), skip), String(f)).toEqual([]);
  });

  it("a prerendered 404 (a switched-off home) is recognised by its .meta", () => {
    const root = fs.mkdtempSync(path.join(os.tmpdir(), "guard-meta-"));
    fs.writeFileSync(path.join(root, "de.html"), "<html id=\"__next_error__\"></html>");
    fs.writeFileSync(path.join(root, "de.meta"), JSON.stringify({ status: 404 }));
    fs.writeFileSync(path.join(root, "en.html"), "<p>en</p>");
    fs.writeFileSync(path.join(root, "en.meta"), JSON.stringify({ headers: {} }));
    expect(isNotFoundPage(path.join(root, "de.html"))).toBe(true);
    expect(isNotFoundPage(path.join(root, "en.html"))).toBe(false);
    expect(isNotFoundPage(path.join(root, "zz.html"))).toBe(false);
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

describe("findPageFile", () => {
  it("finds the page in .next/server/app, elsewhere under an app folder, or returns null", () => {
    const root = fs.mkdtempSync(path.join(os.tmpdir(), "guard-"));
    fs.mkdirSync(path.join(root, "server", "app"), { recursive: true });
    fs.writeFileSync(path.join(root, "server", "app", "index.html"), "<p>home</p>");
    fs.mkdirSync(path.join(root, "output", "app"), { recursive: true });
    fs.writeFileSync(path.join(root, "output", "app", "en.html"), "<p>en</p>");
    fs.mkdirSync(path.join(root, "cache", "app"), { recursive: true });
    fs.writeFileSync(path.join(root, "cache", "app", "fr.html"), "<p>stale</p>");
    expect(findPageFile(root, "index.html")).toBe(path.join(root, "server", "app", "index.html"));
    expect(findPageFile(root, "en.html")).toBe(path.join(root, "output", "app", "en.html"));
    expect(findPageFile(root, "fr.html")).toBeNull();
    fs.rmSync(root, { recursive: true, force: true });
  });
});
