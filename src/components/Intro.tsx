import { Arch } from "./Logo";
import type { CSSProperties } from "react";

/**
 * Short intro (AD-17): CSS only, 1.5 s at most, once per session and never without JS,
 * with prefers-reduced-motion or with Save-Data. Enabled by the script in src/lib/intro.ts.
 */
export function Intro({ label, n }: { label: string; n: number }) {
  return (
    <div className="loader" id="loader" aria-hidden="true">
      <Arch />
      <div className="lw">el Muro</div>
      <div className="lc">
        {/* The counter goes from 00 to n in CSS (--n, see globals.css). */}
        <b style={{ "--n": n } as CSSProperties} /> / {n} <span>{label}</span>
      </div>
    </div>
  );
}
