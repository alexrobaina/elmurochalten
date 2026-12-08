import { image, imageUrl, defaultImageUrl, isImageKey, type ImageKey } from "@/content/images";
import { isUploadedPhoto, uploadedSrcSet, uploadedVariant } from "@/features/photos/urls";
import { translator } from "@/content/dictionaries";
import type { Locale } from "@/lib/i18n";

type Props = {
  photoKey: ImageKey;
  locale: Locale;
  sizes: string;
  className?: string;
  id?: string;
  /** Custom alt text (for example, the dish name). "" for decorative photos. */
  alt?: string;
  priority?: boolean;
};

/** <picture> with AVIF and WebP at several widths (AD-17). Marks the origin for the build draft guard (AD-11). */
export function Photo({ photoKey, locale, sizes, className, id, alt, priority }: Props) {
  const img = image(photoKey);
  const v = img.variants;
  const widths = v?.widths ?? [];
  const srcSet = (f: "avif" | "webp") => widths.map((w) => `${imageUrl(photoKey, w, f)} ${w}w`).join(", ");
  const fallback = defaultImageUrl(photoKey);
  return (
    <picture data-photo={photoKey} data-origin={img.origin}>
      {widths.length > 0 && <source type="image/avif" srcSet={srcSet("avif")} sizes={sizes} />}
      {widths.length > 0 && <source type="image/webp" srcSet={srcSet("webp")} sizes={sizes} />}
      <img
        id={id}
        className={className}
        src={fallback}
        alt={alt ?? img.alt[locale]}
        width={v?.width}
        height={v?.height}
        loading={priority ? "eager" : "lazy"}
        fetchPriority={priority ? "high" : undefined}
        decoding="async"
      />
    </picture>
  );
}

/** "Foto de referencia" mark for stock photos (AD-11), or the Lenga credit. */
export function PhotoMark({ photoKey, locale, style }: { photoKey: ImageKey; locale: Locale; style?: React.CSSProperties }) {
  const img = image(photoKey);
  if (img.origin === "reference") return <span className="ref" style={style}>{translator(locale)("ref")}</span>;
  if (img.credit) return <span className="ref" style={style}>{img.credit}</span>;
  return null;
}

/**
 * A dish photo (`Carta.foto`, already validated by the menu service): a manifest key or a photo uploaded from the panel
 * (AD-21). Uploaded ones use the same <picture> with their 480/800/1200/1600 AVIF and WebP variants, straight from the store
 * (no Vercel image optimization), and count as El Muro's own for the draft guard.
 */
export function DishPhoto({ photo, locale, sizes, className, id, alt, priority }: Omit<Props, "photoKey"> & { photo: string }) {
  if (isImageKey(photo)) return <Photo photoKey={photo} locale={locale} sizes={sizes} className={className} id={id} alt={alt} priority={priority} />;
  if (!isUploadedPhoto(photo)) return null;
  return (
    <picture data-photo="upload" data-origin="el-muro">
      <source type="image/avif" srcSet={uploadedSrcSet(photo, "avif")} sizes={sizes} />
      <source type="image/webp" srcSet={uploadedSrcSet(photo, "webp")} sizes={sizes} />
      <img
        id={id}
        className={className}
        src={uploadedVariant(photo, 800, "webp")}
        alt={alt ?? ""}
        loading={priority ? "eager" : "lazy"}
        fetchPriority={priority ? "high" : undefined}
        decoding="async"
      />
    </picture>
  );
}

/** The dish photo the menu preview (peek) shows: 800 px WebP. */
export function dishPreviewUrl(photo: string): string | undefined {
  if (isImageKey(photo)) return defaultImageUrl(photo) || undefined;
  return isUploadedPhoto(photo) ? uploadedVariant(photo, 800, "webp") : undefined;
}

/** Origin of a dish photo, for the "Foto de referencia" mark of the preview. */
export const dishPhotoOrigin = (photo: string) => (isImageKey(photo) ? image(photo).origin : "el-muro");
