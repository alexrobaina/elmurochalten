// Validación de la entrada del widget (solo servidor: usa zod y libphonenumber).
import { parsePhoneNumberFromString } from "libphonenumber-js/min";
import { z } from "zod";
import { esFecha, esHora } from "@/lib/fechas";
import { esIdioma, IDIOMAS, type Idioma } from "@/lib/i18n";
import type { EntradaReserva } from "./contrato";

/**
 * Normaliza un teléfono a E.164. En español, Argentina es el país por defecto; en inglés y francés el número
 * tiene que traer su código de país (empezar con +), como pide el widget.
 */
export function normalizarTelefono(valor: string, idioma: Idioma = "es"): string | null {
  if (idioma !== "es" && !valor.trim().startsWith("+")) return null;
  const n = parsePhoneNumberFromString(valor, "AR");
  return n && n.isValid() ? n.number : null;
}

/** Casilla de un formulario HTML: "1", "on" o "true" tildada; ausente, no. */
const casilla = z.preprocess((v) => v === true || v === "1" || v === "on" || v === "true", z.boolean());

const textoLimpio = (max: number) => z.string().trim().min(1).max(max);

/** Esquema de la entrada; el teléfono se valida según el idioma de la página. */
export const entradaReservaSchema = (idioma: Idioma) => z.object({
  clave: z.string().regex(/^[0-9A-HJKMNP-TV-Z]{26}$/, "ULID"),
  fecha: z.string().refine(esFecha, "fecha"),
  hora: z.string().refine(esHora, "hora"),
  personas: z.coerce.number().int().min(1).max(100),
  nombre: textoLimpio(80),
  telefono: z.string().transform((v, ctx) => {
    const e164 = normalizarTelefono(v, idioma);
    if (!e164) {
      ctx.addIssue({ code: "custom", message: "telefono" });
      return z.NEVER;
    }
    return e164;
  }),
  email: z.string().trim().pipe(z.email().max(120)),
  idioma: z.enum(IDIOMAS),
  nota: z
    .string()
    .trim()
    .max(500)
    .optional()
    .transform((v) => (v ? v : undefined)),
  acepta_compartida: casilla,
});

export type ResultadoValidacion = { ok: true; data: EntradaReserva } | { ok: false; campos: string[] };

export function validarEntrada(datos: Record<string, unknown>): ResultadoValidacion {
  const r = entradaReservaSchema(esIdioma(datos.idioma) ? datos.idioma : "es").safeParse(datos);
  if (r.success) return { ok: true, data: r.data };
  return { ok: false, campos: [...new Set(r.error.issues.map((i) => String(i.path[0])))] };
}
