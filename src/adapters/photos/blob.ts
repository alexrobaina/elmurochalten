// Vercel Blob: the only place that imports @vercel/blob (AD-1, AD-21). Public photos, never overwritten (each one has
// its own ULID) and cached for a year: a replaced photo gets a new URL.
import { del, put } from "@vercel/blob";
import type { PhotoStore } from "@/features/photos/port";
import { log } from "@/lib/log";

const YEAR_S = 60 * 60 * 24 * 365;

export function blobPhotoStore(token: string): PhotoStore {
  const store: PhotoStore = {
    async put(files) {
      const results = await Promise.allSettled(
        files.map((f) =>
          put(f.path, f.body, { access: "public", token, contentType: f.contentType, addRandomSuffix: false, allowOverwrite: false, cacheControlMaxAge: YEAR_S }),
        ),
      );
      const uploaded = results.flatMap((r) => (r.status === "fulfilled" ? [r.value.url] : []));
      const failed = results.find((r) => r.status === "rejected");
      if (failed) {
        // All or nothing: what did go up is deleted.
        if (uploaded.length) await store.remove(uploaded).catch((error) => log({ event: "photo_remove_failed", error }));
        throw failed.reason;
      }
      return Object.fromEntries(files.map((f, i) => [f.path, (results[i] as PromiseFulfilledResult<{ url: string }>).value.url]));
    },
    async remove(urls) {
      if (urls.length) await del(urls, { token });
    },
  };
  return store;
}
