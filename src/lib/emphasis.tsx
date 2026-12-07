import { Fragment, type ReactNode } from "react";

/** `Un salón que *mira a la montaña*` → "Un salón que <em>mira a la montaña</em>". No HTML in the texts. */
export function emphasis(text: string): ReactNode {
  const parts = text.split("*");
  return parts.map((p, i) => (i % 2 === 1 ? <em key={i}>{p}</em> : <Fragment key={i}>{p}</Fragment>));
}
