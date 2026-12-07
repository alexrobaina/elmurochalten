import { imagen, urlImagen, urlPorDefecto, type ClaveImagen } from "@/content/images";
import { traductor } from "@/content/dictionaries";
import type { Idioma } from "@/lib/i18n";

type Props = {
  clave: ClaveImagen;
  idioma: Idioma;
  sizes: string;
  className?: string;
  id?: string;
  /** Texto alternativo propio (por ejemplo, el nombre del plato). "" para fotos decorativas. */
  alt?: string;
  prioridad?: boolean;
};

/** <picture> con AVIF y WebP en varios anchos (AD-17). Marca el origen para la guarda de build (AD-11). */
export function Foto({ clave, idioma, sizes, className, id, alt, prioridad }: Props) {
  const img = imagen(clave);
  const v = img.variantes;
  const anchos = v?.widths ?? [];
  const srcSet = (f: "avif" | "webp") => anchos.map((w) => `${urlImagen(clave, w, f)} ${w}w`).join(", ");
  const fallback = urlPorDefecto(clave);
  return (
    <picture data-foto={clave} data-origen={img.origen}>
      {anchos.length > 0 && <source type="image/avif" srcSet={srcSet("avif")} sizes={sizes} />}
      {anchos.length > 0 && <source type="image/webp" srcSet={srcSet("webp")} sizes={sizes} />}
      <img
        id={id}
        className={className}
        src={fallback}
        alt={alt ?? img.alt[idioma]}
        width={v?.width}
        height={v?.height}
        loading={prioridad ? "eager" : "lazy"}
        fetchPriority={prioridad ? "high" : undefined}
        decoding="async"
      />
    </picture>
  );
}

/** Marca "Foto de referencia" para las fotos de stock (AD-11), o el crédito de Lenga. */
export function MarcaFoto({ clave, idioma, style }: { clave: ClaveImagen; idioma: Idioma; style?: React.CSSProperties }) {
  const img = imagen(clave);
  if (img.origen === "referencia") return <span className="ref" style={style}>{traductor(idioma)("ref")}</span>;
  if (img.credito) return <span className="ref" style={style}>{img.credito}</span>;
  return null;
}
