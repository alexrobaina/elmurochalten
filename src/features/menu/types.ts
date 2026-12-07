import type { Textos } from "@/lib/i18n";

// Hojas Secciones y Carta (ver arquitectura, modelo de datos). Las editan personas; la app solo lee (AD-2).
export type Seccion = { id: string; orden: number; nombre: Textos; visible: boolean };

export type Plato = {
  id: string;
  seccionId: string;
  orden: number;
  nombre: Textos;
  descripcion?: Textos;
  /** Entero en pesos. */
  precio: number;
  /** Clave del manifiesto src/content/images.ts. */
  foto?: string;
  veggie: boolean;
  visible: boolean;
};

export type CartaCruda = { secciones: Seccion[]; platos: Plato[] };

/** Plato listo para mostrar en un idioma. */
export type PlatoVista = {
  id: string;
  nombre: string;
  /** Debajo del nombre: la descripción, o el nombre en los otros idiomas. */
  bajada: string;
  precio: number;
  foto?: string;
  veggie: boolean;
};

export type SeccionVista = { id: string; nombre: string; veggie: boolean; platos: PlatoVista[] };
