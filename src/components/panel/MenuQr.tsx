// Panel · Carta: the QR for the tables (12/12/2026). It leads to the Spanish menu page, where the languages come first,
// so one printed code serves every visitor. Built on the server from the site's public address (NEXT_PUBLIC_SITE_URL):
// when the domain changes, the code changes with it, and an old print would need reprinting.
import QRCode from "qrcode";
import { menuPath } from "@/lib/i18n";
import { SITE_URL } from "@/lib/site-url";

const COLOR = { dark: "#2E1E15", light: "#FFFFFF" };

export async function MenuQr() {
  const url = `${SITE_URL}${menuPath("es")}`;
  // "M" correction: survives a stain or a crease on a table card without making the code too dense.
  const options = { errorCorrectionLevel: "M" as const, margin: 2, color: COLOR };
  const [svg, png] = await Promise.all([QRCode.toString(url, { ...options, type: "svg" }), QRCode.toDataURL(url, { ...options, width: 1200 })]);
  const svgHref = `data:image/svg+xml;charset=utf-8,${encodeURIComponent(svg)}`;
  return (
    <details className="pn-qr">
      <summary>QR de la carta para las mesas</summary>
      <div className="pn-qr-body">
        {/* eslint-disable-next-line @next/next/no-img-element -- an inline QR, already the right size */}
        <img className="pn-qr-code" src={svgHref} alt={`Código QR que abre ${url}`} width={180} height={180} />
        <div className="pn-qr-text">
          <p className="pn-help">
            Abre <b>{url.replace(/^https?:\/\//, "")}</b>. Ahí cada cliente elige su idioma.
          </p>
          <div className="pn-button-row">
            <a className="pn-button pn-button-small" href={svgHref} download="el-muro-qr-carta.svg">
              Bajar para imprenta (SVG)
            </a>
            <a className="pn-button pn-button-small pn-button-light" href={png} download="el-muro-qr-carta.png">
              Bajar imagen (PNG)
            </a>
          </div>
          {/localhost|vercel\.app/.test(url) ? <p className="pn-help pn-text-alert">Ojo: todavía no es el dominio definitivo. Imprimilo cuando la web tenga su dominio.</p> : null}
        </div>
      </div>
    </details>
  );
}
