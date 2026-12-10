// The site texts El Muro can change from the panel's Textos screen (AD-21, part 2): only the ones seen on the page, by
// block in page order (decision of 09/12/2026). The single source of what is editable: the panel lists these, the server
// action accepts only these and the site ignores any other key in the Textos tab. Booking form, confirmation, WhatsApp
// and mail templates, accessibility and SEO texts stay in code only (src/content/dictionaries.ts keeps the defaults).
// Labels are panel copy, in Spanish (AD-8).
import type { TextKey } from "./dictionaries";

export type EditableText = {
  key: TextKey;
  /** What the owner sees in the list: where on the page the text is. */
  label: string;
  /** A paragraph: edited in a textarea. */
  long?: boolean;
  /**
   * Longest text this place takes (≤ 600, the default): labels, the cover title lines, the button and the round badge
   * (an SVG text on a circle) break the layout with a sentence.
   */
  max?: number;
};

export type TextGroup = { id: string; label: string; keys: EditableText[] };

export const TEXT_GROUPS: TextGroup[] = [
  {
    id: "hero",
    label: "Portada",
    keys: [
      { key: "h.l1", label: "Título · línea 1", max: 20 },
      { key: "h.l2", label: "Título · línea 2 (en cursiva)", max: 20 },
      { key: "h.lede", label: "Bajada", long: true },
      { key: "h.k1", label: "Rótulo de la dirección", max: 16 },
      { key: "h.k2", label: "Rótulo de los años", max: 16 },
      { key: "h.v2", label: "Años abiertos" },
      { key: "badge", label: "Texto del sello redondo", max: 46 },
      { key: "cta.mesa", label: "Botón para reservar (portada y menú)", max: 24 },
    ],
  },
  {
    id: "manifesto",
    label: "La casa",
    keys: [
      { key: "m.k", label: "Rótulo", max: 40 },
      { key: "m.title", label: "Título", long: true },
      { key: "m.body", label: "Texto", long: true },
      { key: "m.cap", label: "Pie de la foto" },
      { key: "m.sign", label: "Firma" },
      { key: "m.note", label: "Nota bajo la firma" },
    ],
  },
  {
    id: "day",
    label: "Un día en El Muro",
    keys: [
      { key: "d.k", label: "Título", max: 32 },
      { key: "d1.l", label: "12:00 · rótulo", max: 24 },
      { key: "d1.t", label: "12:00 · título" },
      { key: "d1.p", label: "12:00 · texto", long: true },
      { key: "d2.l", label: "14:00 · rótulo", max: 24 },
      { key: "d2.t", label: "14:00 · título" },
      { key: "d2.p", label: "14:00 · texto", long: true },
      { key: "d3.l", label: "18:00 · rótulo", max: 24 },
      { key: "d3.t", label: "18:00 · título" },
      { key: "d3.p", label: "18:00 · texto", long: true },
      { key: "d4.l", label: "21:00 · rótulo", max: 24 },
      { key: "d4.t", label: "21:00 · título" },
      { key: "d4.p", label: "21:00 · texto", long: true },
    ],
  },
  {
    id: "menu",
    label: "La carta",
    keys: [
      { key: "c.t", label: "Título" },
      { key: "c.p", label: "Bajada" },
      { key: "c.hover", label: "Ayuda en la computadora" },
      { key: "c.note", label: "Nota al pie de la carta" },
    ],
  },
  {
    id: "place",
    label: "El lugar",
    keys: [
      { key: "p.k", label: "Rótulo", max: 20 },
      { key: "p.t", label: "Título" },
      { key: "p.c1", label: "Pie de la foto 1" },
      { key: "p.c2", label: "Pie de la foto 2" },
      { key: "p.c3", label: "Pie de la foto 3" },
      { key: "p.c4", label: "Pie de la foto 4" },
      { key: "p.c5", label: "Pie de la foto 5" },
    ],
  },
  {
    id: "facts",
    label: "El lugar · en números",
    keys: [
      { key: "fa.1", label: "Junto a los años" },
      { key: "fa.2", label: "Junto al número de idiomas" },
      { key: "fa.3", label: "Junto a las 12:00" },
    ],
  },
  {
    id: "where",
    label: "Dónde estamos",
    keys: [
      { key: "mo.k", label: "Rótulo", max: 24 },
      { key: "mo.t", label: "Título" },
      { key: "mo.p", label: "Texto", long: true },
    ],
  },
  {
    id: "booking",
    label: "Reservas",
    keys: [
      { key: "r.k", label: "Rótulo", max: 20 },
      { key: "r.t", label: "Título" },
      { key: "r.p", label: "Bajada", long: true },
      { key: "r.a", label: "Dato 1 · rótulo", max: 32 },
      { key: "r.av", label: "Dato 1 · valor (tolerancia)" },
      { key: "r.b", label: "Dato 2 · rótulo", max: 20 },
      { key: "r.bv", label: "Dato 2 · valor" },
      { key: "r.c", label: "Dato 3 · rótulo", max: 20 },
      { key: "r.cv", label: "Dato 3 · valor" },
      { key: "r.mediodia", label: "Aviso del mediodía", long: true },
    ],
  },
  {
    id: "footer",
    label: "Pie de página",
    keys: [
      { key: "ft.d", label: "Rótulo de la dirección", max: 16 },
      { key: "ft.mapa", label: "Link al mapa (pie y Dónde estamos)", max: 20 },
      { key: "ft.h", label: "Rótulo de los horarios", max: 16 },
      { key: "ft.ht", label: "Horario del foodtruck" },
      { key: "ft.c", label: "Rótulo del contacto", max: 16 },
      { key: "ft.i", label: "Rótulo de los idiomas", max: 16 },
      { key: "ft.thanks", label: "Agradecimiento", long: true },
    ],
  },
];

export const EDITABLE_TEXTS: EditableText[] = TEXT_GROUPS.flatMap((g) => g.keys);
export const EDITABLE_KEYS: TextKey[] = EDITABLE_TEXTS.map((t) => t.key);

const BY_KEY = new Map<string, EditableText>(EDITABLE_TEXTS.map((t) => [t.key, t]));

export const isEditableKey = (key: unknown): key is TextKey => typeof key === "string" && BY_KEY.has(key);
export const editableText = (key: string): EditableText | undefined => BY_KEY.get(key);
