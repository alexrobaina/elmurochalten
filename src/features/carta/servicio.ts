import { esClaveImagen, imagen } from "@/content/images";
import { IDIOMAS, traducir, type Idioma } from "@/lib/i18n";
import { log } from "@/lib/log";
import { falla, ok, type Resultado } from "@/lib/resultado";
import type { CartaRepo } from "./puerto";
import type { CartaCruda, Plato, PlatoVista, SeccionVista } from "./tipos";

const porOrden = <T extends { orden: number }>(a: T, b: T) => a.orden - b.orden;

function bajada(plato: Plato, idioma: Idioma): string {
  if (plato.descripcion) return traducir(plato.descripcion, idioma);
  // Sin descripción: el nombre en los otros idiomas, como en la carta impresa.
  const otros = idioma === "es" ? IDIOMAS.filter((i) => i !== "es") : (["es"] as const);
  const nombres = otros.map((i) => (i === "es" ? plato.nombre.es : plato.nombre[i]?.trim())).filter(Boolean) as string[];
  const propio = traducir(plato.nombre, idioma);
  return [...new Set(nombres)].filter((n) => n !== propio).join(" · ");
}

export function platoVista(plato: Plato, idioma: Idioma): PlatoVista {
  let foto: string | undefined;
  if (plato.foto) {
    // Las fotos de referencia (stock) no van en la carta: un plato sin foto propia sale sin miniatura.
    if (esClaveImagen(plato.foto)) foto = imagen(plato.foto).origen === "referencia" ? undefined : plato.foto;
    else log({ evento: "carta_foto_desconocida", plato: plato.id, foto: plato.foto });
  }
  return {
    id: plato.id,
    nombre: traducir(plato.nombre, idioma),
    bajada: bajada(plato, idioma),
    precio: plato.precio,
    foto,
    veggie: plato.veggie,
  };
}

/** Secciones visibles en orden, cada una con sus platos visibles en orden. Las secciones vacías no se muestran. */
export function armarCarta(carta: CartaCruda, idioma: Idioma): SeccionVista[] {
  return carta.secciones
    .filter((s) => s.visible)
    .sort(porOrden)
    .map((s) => {
      const platos = carta.platos.filter((p) => p.visible && p.seccionId === s.id).sort(porOrden);
      return {
        id: s.id,
        nombre: traducir(s.nombre, idioma),
        veggie: platos.length > 0 && platos.every((p) => p.veggie),
        platos: platos.map((p) => platoVista(p, idioma)),
      };
    })
    .filter((s) => s.platos.length > 0);
}

export async function getCarta(repo: CartaRepo, idioma: Idioma): Promise<Resultado<SeccionVista[], "servicio_no_disponible">> {
  const r = await repo.leerCarta();
  if (!r.ok) return falla(r.error);
  return ok(armarCarta(r.data, idioma));
}

/** El plato de la casa (`plato_destacado` de Config), si existe y se ve en la carta: visible y en una sección visible. */
export function platoDestacado(carta: CartaCruda, id: string, idioma: Idioma): (PlatoVista & { descripcion?: string }) | null {
  if (!id) return null;
  const p = carta.platos.find((x) => x.id === id && x.visible);
  if (!p || !carta.secciones.some((s) => s.id === p.seccionId && s.visible)) return null;
  return { ...platoVista(p, idioma), descripcion: p.descripcion ? traducir(p.descripcion, idioma) : undefined };
}
