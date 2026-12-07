import { Fragment, type ReactNode } from "react";

/** `Un salón que *mira a la montaña*` → "Un salón que <em>mira a la montaña</em>". Sin HTML en los textos. */
export function enfasis(texto: string): ReactNode {
  const partes = texto.split("*");
  return partes.map((p, i) => (i % 2 === 1 ? <em key={i}>{p}</em> : <Fragment key={i}>{p}</Fragment>));
}
