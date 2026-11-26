import { Arco } from "./Logo";
import type { CSSProperties } from "react";

/**
 * Intro breve (AD-17): solo CSS, como mucho 1,5 s, una vez por sesión y nunca sin JS,
 * con prefers-reduced-motion o con Save-Data. La activa el script de src/lib/intro.ts.
 */
export function Intro({ etiqueta, n }: { etiqueta: string; n: number }) {
  return (
    <div className="loader" id="loader" aria-hidden="true">
      <Arco />
      <div className="lw">el Muro</div>
      <div className="lc">
        {/* El contador sube de 00 a n en CSS (--n, ver globals.css). */}
        <b style={{ "--n": n } as CSSProperties} /> / {n} <span>{etiqueta}</span>
      </div>
    </div>
  );
}
