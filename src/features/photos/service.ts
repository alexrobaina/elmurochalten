// Uploaded dish photos (AD-21): the browser already shrank them (longest side ≤ 2000 px); here they are validated
// with sharp (JPEG, PNG or WebP, < 4 MB) and turned into 480/800/1200/1600 in AVIF and WebP, uploaded to the PhotoStore.
// The site serves them with the same <picture> as the manifest photos, without Vercel's image optimization.
import sharp from "sharp";
import { ulid } from "ulid";
import { log } from "@/lib/log";
import { fail, ok, type Result } from "@/lib/result";
import type { PhotoFile, PhotoStore } from "./port";
import { UPLOAD_FORMATS, UPLOAD_WIDTHS, isUploadedPhoto, uploadPath, uploadedVariants } from "./urls";

/** A bit under the action's 4 MB body limit, so an oversized photo gets `invalid_photo` and not a failed request. */
export const MAX_PHOTO_BYTES = Math.floor(3.9 * 1024 * 1024);
/** Beyond this the photo is refused before decoding it (a 2000 px side is ~4 MP; a phone photo, up to ~50). */
const MAX_PIXELS = 60_000_000;
const ACCEPTED = new Set(["jpeg", "png", "webp"]);

export type PhotoError = "invalid_photo" | "photo_store_unavailable";

/** Validates and generates the variants. `invalid_photo`: too big, not an image, or another format. */
export async function photoVariants(bytes: Buffer, dishId: string, id = ulid()): Promise<Result<PhotoFile[], "invalid_photo">> {
  if (!bytes.length || bytes.length > MAX_PHOTO_BYTES) return fail("invalid_photo");
  try {
    // One input for every variant; rotate() applies the EXIF orientation and metadata is not copied to the output
    // (no GPS location).
    const source = sharp(bytes, { limitInputPixels: MAX_PIXELS });
    const meta = await source.metadata();
    if (!meta.format || !ACCEPTED.has(meta.format) || !meta.width || !meta.height) return fail("invalid_photo");
    const resized = (width: number) => source.clone().rotate().resize({ width, withoutEnlargement: true });
    const file = (width: (typeof UPLOAD_WIDTHS)[number], format: (typeof UPLOAD_FORMATS)[number], body: Buffer): PhotoFile => ({
      path: uploadPath(dishId, id, width, format),
      body,
      contentType: `image/${format}`,
    });
    const webp = await Promise.all(UPLOAD_WIDTHS.map(async (w) => file(w, "webp", await resized(w).webp({ quality: 78 }).toBuffer())));
    // AVIF is heavy on CPU and memory: one at a time.
    const avif: PhotoFile[] = [];
    for (const w of UPLOAD_WIDTHS) avif.push(file(w, "avif", await resized(w).avif({ quality: 50, effort: 4 }).toBuffer()));
    return ok([...webp, ...avif]);
  } catch (error) {
    log({ event: "photo_invalid", error });
    return fail("invalid_photo");
  }
}

/** Uploads a dish photo. Returns the URL to save in `foto` (the 1200 px WebP). If the store fails, nothing is left. */
export async function uploadDishPhoto(bytes: Buffer, dishId: string, store: PhotoStore): Promise<Result<{ url: string }, PhotoError>> {
  const variants = await photoVariants(bytes, dishId);
  if (!variants.ok) return variants;
  const main = variants.data.find((f) => f.path.endsWith("-1200.webp"))!.path;
  let urls: Record<string, string>;
  try {
    urls = await store.put(variants.data);
  } catch (error) {
    log({ event: "photo_upload_failed", error });
    return fail("photo_store_unavailable");
  }
  const url = urls[main];
  if (!isUploadedPhoto(url)) {
    // The store answered with a URL the site would discard: better not to save it.
    log({ event: "photo_unexpected_url" });
    await removeUploadedPhoto(Object.values(urls), store);
    return fail("photo_store_unavailable");
  }
  return ok({ url });
}

/** Deletes an uploaded photo (all its variants), or the given URLs. Best effort: a failure is only logged. */
export async function removeUploadedPhoto(urlOrUrls: string | string[] | undefined, store: PhotoStore | null): Promise<void> {
  if (!store || !urlOrUrls) return;
  const urls = Array.isArray(urlOrUrls) ? urlOrUrls : isUploadedPhoto(urlOrUrls) ? uploadedVariants(urlOrUrls) : [];
  if (!urls.length) return;
  try {
    await store.remove(urls);
  } catch (error) {
    log({ event: "photo_remove_failed", error });
  }
}
