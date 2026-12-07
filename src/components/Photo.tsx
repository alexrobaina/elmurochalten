import { image, imageUrl, defaultImageUrl, type ImageKey } from "@/content/images";
import { translator } from "@/content/dictionaries";
import type { Locale } from "@/lib/i18n";

type Props = {
  photoKey: ImageKey;
  locale: Locale;
  sizes: string;
  className?: string;
  id?: string;
  /** Texto alternativo propio (por ejemplo, el nombre del plato). "" para fotos decorativas. */
  alt?: string;
  priority?: boolean;
};

/** <picture> con AVIF y WebP en varios anchos (AD-17). Marca el origen para la guarda de build (AD-11). */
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

/** Marca "Foto de referencia" para las fotos de stock (AD-11), o el crédito de Lenga. */
export function PhotoMark({ photoKey, locale, style }: { photoKey: ImageKey; locale: Locale; style?: React.CSSProperties }) {
  const img = image(photoKey);
  if (img.origin === "reference") return <span className="ref" style={style}>{translator(locale)("ref")}</span>;
  if (img.credit) return <span className="ref" style={style}>{img.credit}</span>;
  return null;
}
