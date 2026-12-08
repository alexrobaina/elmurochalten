// Which photo URLs count as ours (AD-11, AD-21) and the variants derived without the network.
import { afterEach, describe, expect, it, vi } from "vitest";
import { isUploadedPhoto, uploadPath, uploadedPhotoDish, uploadedSrcSet, uploadedVariant, uploadedVariants } from "./urls";

const url = "https://abc123xyz.public.blob.vercel-storage.com/carta/locro/01JDQ8Z6V3X9K2M4N5P6Q7R8S9-1200.webp";

afterEach(() => vi.unstubAllEnvs());

describe("uploaded photo URLs", () => {
  it("our pattern in the Blob store", () => {
    expect(isUploadedPhoto(url)).toBe(true);
  });

  it.each([
    ["someone else's site", "https://example.com/carta/locro/01JDQ8Z6V3X9K2M4N5P6Q7R8S9-1200.webp"],
    ["http", url.replace("https", "http")],
    ["another path", url.replace("/carta/", "/otra/")],
    ["another variant", url.replace("-1200.webp", "-480.avif")],
    ["a query string", `${url}?x=1`],
    ["a lookalike host", url.replace(".public.blob.vercel-storage.com", ".public.blob.vercel-storage.com.evil.io")],
    ["not text", 42],
  ])("%s: not ours", (_, v) => {
    expect(isUploadedPhoto(v)).toBe(false);
  });

  it("the local folder counts only with DATA_SOURCE=local", async () => {
    const local = "/uploads-local/carta/locro/01JDQ8Z6V3X9K2M4N5P6Q7R8S9-1200.webp";
    expect(isUploadedPhoto(local)).toBe(true);
    vi.resetModules();
    vi.stubEnv("DATA_SOURCE", "sheets");
    vi.stubEnv("GOOGLE_SHEET_ID", "x");
    vi.stubEnv("GOOGLE_SERVICE_ACCOUNT_EMAIL", "a@b.iam.gserviceaccount.com");
    vi.stubEnv("GOOGLE_PRIVATE_KEY", "k");
    vi.stubEnv("PANEL_SECRET", "p".repeat(32));
    vi.stubEnv("GOOGLE_OAUTH_CLIENT_ID", "id");
    vi.stubEnv("GOOGLE_OAUTH_CLIENT_SECRET", "s");
    const fresh = await import("./urls");
    expect(fresh.isUploadedPhoto(local)).toBe(false);
    expect(fresh.isUploadedPhoto(url)).toBe(true);
  });

  it("variants by suffix, no network", () => {
    expect(uploadPath("locro", "01JDQ8Z6V3X9K2M4N5P6Q7R8S9", 480, "avif")).toBe("carta/locro/01JDQ8Z6V3X9K2M4N5P6Q7R8S9-480.avif");
    expect(uploadedVariant(url, 800, "avif")).toBe(url.replace("-1200.webp", "-800.avif"));
    expect(uploadedVariants(url)).toHaveLength(8);
    expect(uploadedSrcSet(url, "webp")).toBe(
      `${url.replace("1200.webp", "480.webp")} 480w, ${url.replace("1200.webp", "800.webp")} 800w, ${url} 1200w, ${url.replace("1200.webp", "1600.webp")} 1600w`,
    );
  });

  it("the dish an uploaded photo belongs to", () => {
    expect(uploadedPhotoDish(url)).toBe("locro");
    expect(uploadedPhotoDish("https://example.com/carta/locro/x.webp")).toBeNull();
  });
});
