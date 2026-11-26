// Validación de la entrada del widget (solo servidor: usa zod y libphonenumber).
import { parsePhoneNumberFromString } from "libphonenumber-js/min";
import { z } from "zod";
import { esFecha, esHora } from "@/lib/fechas";
import { IDIOMAS } from "@/lib/i18n";
import type { EntradaReserva } from "./contrato";

/** Normaliza un teléfono a E.164, con Argentina como país por defecto. */
export function normalizarTelefono(valor: string): string | null {
  const n = parsePhoneNumberFromString(valor, "AR");
  return n && n.isValid() ? n.number : null;
}

const textoLimpio = (max: number) => z.string().trim().min(1).max(max);

export const entradaReservaSchema = z.object({
  clave: z.string().regex(/^[0-9A-HJKMNP-TV-Z]{26}$/, "ULID"),
  fecha: z.string().refine(esFecha, "fecha"),
  hora: z.string().refine(esHora, "hora"),
  personas: z.coerce.number().int().min(1),
  nombre: textoLimpio(80),
  telefono: z.string().transform((v, ctx) => {
    const e164 = normalizarTelefono(v);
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
});

export type ResultadoValidacion = { ok: true; data: EntradaReserva } | { ok: false; campos: string[] };

export function validarEntrada(datos: Record<string, unknown>): ResultadoValidacion {
  const r = entradaReservaSchema.safeParse(datos);
  if (r.success) return { ok: true, data: r.data };
  return { ok: false, campos: [...new Set(r.error.issues.map((i) => String(i.path[0])))] };
}
