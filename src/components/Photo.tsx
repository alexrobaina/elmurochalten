import { image, imageUrl, defaultImageUrl, type ImageKey } from "@/content/images";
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
