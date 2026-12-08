// Dish photos on the site (AD-21): an uploaded one renders the same <picture> as the manifest photos, straight from the
// store; someone else's URL renders nothing.
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { DishPhoto, dishPreviewUrl } from "./Photo";

const url = "https://abc123xyz.public.blob.vercel-storage.com/carta/locro/01JDQ8Z6V3X9K2M4N5P6Q7R8S9-1200.webp";
const at = (w: number, f: string) => url.replace("-1200.webp", `-${w}.${f}`);

describe("DishPhoto", () => {
  it("uploaded photo: <picture data-origin=el-muro> with AVIF and WebP srcsets and the 800 WebP as src", () => {
    const html = renderToStaticMarkup(createElement(DishPhoto, { photo: url, locale: "es", sizes: "84px", alt: "" }));
    expect(html).toContain('<picture data-photo="upload" data-origin="el-muro">');
    expect(html).toContain(`<source type="image/avif" srcSet="${[480, 800, 1200, 1600].map((w) => `${at(w, "avif")} ${w}w`).join(", ")}" sizes="84px"/>`);
    expect(html).toContain(`<source type="image/webp" srcSet="${[480, 800, 1200, 1600].map((w) => `${at(w, "webp")} ${w}w`).join(", ")}" sizes="84px"/>`);
    expect(html).toContain(`src="${at(800, "webp")}"`);
    expect(html).toContain('loading="lazy"');
  });

  it("someone else's URL renders nothing", () => {
    expect(renderToStaticMarkup(createElement(DishPhoto, { photo: "https://example.com/locro.jpg", locale: "es", sizes: "84px" }))).toBe("");
  });

  it("manifest key: the manifest <picture>", () => {
    expect(renderToStaticMarkup(createElement(DishPhoto, { photo: "locro", locale: "es", sizes: "84px" }))).toContain('data-photo="locro"');
  });
});

describe("dishPreviewUrl", () => {
  it("800 px WebP for uploads, the manifest's default for keys, nothing for other URLs", () => {
    expect(dishPreviewUrl(url)).toBe(at(800, "webp"));
    expect(dishPreviewUrl("locro")).toBe("/img/locro-800.webp");
    expect(dishPreviewUrl("https://example.com/locro.jpg")).toBeUndefined();
  });
});
