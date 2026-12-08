// Shrinks a phone photo in the browser before uploading it (AD-21): longest side ≤ 2000 px, JPEG, under the server
// action's 4 MB limit. That keeps the upload below Vercel's 4.5 MB function body without a direct-upload flow.
export const MAX_SIDE = 2000;
const MAX_BYTES = 3.8 * 1024 * 1024;

async function decode(file: Blob): Promise<ImageBitmap | HTMLImageElement> {
  try {
    // Applies the EXIF orientation: a portrait photo stays upright.
    return await createImageBitmap(file, { imageOrientation: "from-image" });
  } catch {
    // Older browsers: through an <img>, which also applies the orientation.
    const url = URL.createObjectURL(file);
    try {
      const img = new Image();
      img.decoding = "async";
      img.src = url;
      await img.decode();
      return img;
    } finally {
      URL.revokeObjectURL(url);
    }
  }
}

const toBlob = (canvas: HTMLCanvasElement, quality: number) =>
  new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, "image/jpeg", quality));

export async function shrinkPhoto(file: Blob, maxSide = MAX_SIDE): Promise<Blob> {
  const image = await decode(file);
  const w0 = "naturalWidth" in image ? image.naturalWidth : image.width;
  const h0 = "naturalHeight" in image ? image.naturalHeight : image.height;
  if (!w0 || !h0) throw new Error("empty image");
  const scale = Math.min(1, maxSide / Math.max(w0, h0));
  const canvas = document.createElement("canvas");
  canvas.width = Math.round(w0 * scale);
  canvas.height = Math.round(h0 * scale);
  const ctx = canvas.getContext("2d");
  if (!ctx) throw new Error("no canvas");
  ctx.imageSmoothingQuality = "high";
  ctx.drawImage(image, 0, 0, canvas.width, canvas.height);
  if ("close" in image) image.close();
  for (const q of [0.86, 0.76, 0.62]) {
    const blob = await toBlob(canvas, q);
    if (blob && blob.size <= MAX_BYTES) return blob;
  }
  throw new Error("photo too big");
}
