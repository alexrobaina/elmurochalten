// Uploaded photos (AD-21): sharp validates (JPEG/PNG/WebP, under 4 MB) and makes 480/800/1200/1600 in AVIF and WebP; if the store
// fails, nothing is left and the spreadsheet isn't touched (the caller only writes `foto` with ok).
import sharp from "sharp";
import { describe, expect, it } from "vitest";
import type { PhotoFile, PhotoStore } from "./port";
import { MAX_PHOTO_BYTES, photoVariants, uploadDishPhoto } from "./service";
import { isUploadedPhoto } from "./urls";

const jpeg = (width = 2000, height = 1500) => sharp({ create: { width, height, channels: 3, background: { r: 180, g: 120, b: 80 } } }).jpeg().toBuffer();

function store(fail = false) {
  const kept: PhotoFile[] = [];
  const s: PhotoStore = {
    async put(files) {
      if (fail) throw new Error("blob down");
      kept.push(...files);
      return Object.fromEntries(files.map((f) => [f.path, `https://abc123xyz.public.blob.vercel-storage.com/${f.path}`]));
    },
    async remove() {},
  };
  return { s, kept };
}

describe("dish photo upload", () => {
  it("eight variants: 480, 800, 1200 and 1600 in AVIF and WebP, never wider than asked", async () => {
    const r = await photoVariants(await jpeg(), "locro", "01JDQ8Z6V3X9K2M4N5P6Q7R8S9");
    if (!r.ok) throw new Error(r.error);
    expect(r.data.map((f) => f.path).sort()).toEqual(
      ["480", "800", "1200", "1600"].flatMap((w) => ["avif", "webp"].map((f) => `carta/locro/01JDQ8Z6V3X9K2M4N5P6Q7R8S9-${w}.${f}`)).sort(),
    );
    const small = r.data.find((f) => f.path.endsWith("-480.webp"))!;
    expect((await sharp(small.body).metadata()).width).toBe(480);
    expect((await sharp(r.data.find((f) => f.path.endsWith("-1200.avif"))!.body).metadata()).format).toBe("heif");
    expect((await sharp(r.data.find((f) => f.path.endsWith("-1600.webp"))!.body).metadata()).width).toBe(1600);
  });

  it("PNG and WebP are accepted; a GIF, text or an empty file are not", async () => {
    const png = await sharp(await jpeg(800, 600)).png().toBuffer();
    expect((await photoVariants(png, "locro")).ok).toBe(true);
    const gif = await sharp(await jpeg(100, 100)).gif().toBuffer();
    expect(await photoVariants(gif, "locro")).toEqual({ ok: false, error: "invalid_photo" });
    expect(await photoVariants(Buffer.from("not an image"), "locro")).toEqual({ ok: false, error: "invalid_photo" });
    expect(await photoVariants(Buffer.alloc(0), "locro")).toEqual({ ok: false, error: "invalid_photo" });
  });

  it("over the limit (a bit under the 4 MB action body): invalid_photo without decoding it", async () => {
    expect(MAX_PHOTO_BYTES).toBeLessThan(4 * 1024 * 1024);
    expect(await photoVariants(Buffer.alloc(MAX_PHOTO_BYTES + 1), "locro")).toEqual({ ok: false, error: "invalid_photo" });
  });

  it("uploads and returns the 1200 px WebP URL, one of ours", async () => {
    const { s, kept } = store();
    const r = await uploadDishPhoto(await jpeg(), "locro", s);
    expect(r.ok && isUploadedPhoto(r.data.url) && r.data.url.endsWith("-1200.webp")).toBe(true);
    expect(kept).toHaveLength(8);
  });

  it("the store fails: photo_store_unavailable", async () => {
    expect(await uploadDishPhoto(await jpeg(), "locro", store(true).s)).toEqual({ ok: false, error: "photo_store_unavailable" });
  });
});
