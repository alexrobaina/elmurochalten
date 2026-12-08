// Uploaded dish photos (AD-21): their path, which URLs are accepted and the variants derived from the stored URL,
// without asking the network for anything. `Carta.foto` keeps the 1200 px WebP; the rest are the same name with
// another suffix: carta/<dish-id>/<ulid>-<width>.<format>. What is enforced is the Vercel Blob public host plus that
// path layout (any store); only the panel uploads them.
import { env } from "@/lib/env";

/** 1600 for the featured dish at full width on large or retina screens; `foto` still stores the 1200 WebP. */
export const UPLOAD_WIDTHS = [480, 800, 1200, 1600] as const;
export const UPLOAD_FORMATS = ["avif", "webp"] as const;
export type UploadWidth = (typeof UPLOAD_WIDTHS)[number];
export type UploadFormat = (typeof UPLOAD_FORMATS)[number];

/** Folder of the local photos (DATA_SOURCE=local), inside public/ and ignored by git. */
export const LOCAL_UPLOADS_DIR = "uploads-local";

const ULID = "[0-9A-HJKMNP-TV-Z]{26}";
const SLUG = "[a-z0-9]+(?:-[a-z0-9]+)*";
const PATH = `carta/(${SLUG})/(${ULID})-1200\\.webp`;
/** Public URL of a Vercel Blob store (any store), with our path layout. */
const BLOB = new RegExp(`^https://[a-z0-9]+\\.public\\.blob\\.vercel-storage\\.com/${PATH}$`);
const LOCAL = new RegExp(`^/${LOCAL_UPLOADS_DIR}/${PATH}$`);

/** Local photos (served from public/) only count with DATA_SOURCE=local: never on the real site. */
const allowLocal = () => {
  try {
    return env().DATA_SOURCE === "local";
  } catch {
    return false;
  }
};

/** Is it a photo uploaded from the panel? Blob public URL with our path layout, or the local folder in development. */
export function isUploadedPhoto(value: unknown): value is string {
  if (typeof value !== "string") return false;
  return BLOB.test(value) || (LOCAL.test(value) && allowLocal());
}

/** The dish id in an uploaded photo's path (carta/<dish-id>/…), or null if it isn't an uploaded photo. */
export function uploadedPhotoDish(value: unknown): string | null {
  if (!isUploadedPhoto(value)) return null;
  return (BLOB.exec(value) ?? LOCAL.exec(value))?.[1] ?? null;
}

/** Store path (no domain) of a variant: carta/<dish-id>/<ulid>-<width>.<format>. */
export const uploadPath = (dishId: string, id: string, width: UploadWidth, format: UploadFormat) => `carta/${dishId}/${id}-${width}.${format}`;

/** URL of another variant of the same uploaded photo. */
export const uploadedVariant = (url: string, width: UploadWidth, format: UploadFormat) => url.replace(/-1200\.webp$/, `-${width}.${format}`);

/** Every variant URL of an uploaded photo (to delete it). */
export const uploadedVariants = (url: string) => UPLOAD_WIDTHS.flatMap((w) => UPLOAD_FORMATS.map((f) => uploadedVariant(url, w, f)));

/** srcset of one format, from 480 to 1600. */
export const uploadedSrcSet = (url: string, format: UploadFormat) => UPLOAD_WIDTHS.map((w) => `${uploadedVariant(url, w, format)} ${w}w`).join(", ");
