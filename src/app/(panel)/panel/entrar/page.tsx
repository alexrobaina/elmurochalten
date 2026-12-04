// Panel · Entrar (AD-8): "Entrar con Google". Después del login vuelve a la pantalla pedida. En una máquina de
// desarrollo sin cliente OAuth, el login es simulado.
import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { Suspense } from "react";
import { Cargando, Encabezado } from "@/components/panel/Encabezado";
import { vueltaSegura } from "@/features/panel/sesion";
import { leerSesion, loginSimulado, MAIL_SIMULADO } from "@/lib/panel/sesion";

export const metadata: Metadata = { title: "Entrar" };

type Props = { searchParams: Promise<{ vuelta?: string | string[]; error?: string | string[] }> };

export default function Page({ searchParams }: Props) {
  return (
    <Suspense fallback={<Cargando titulo="Entrar al panel" />}>
      <Entrar searchParams={searchParams} />
    </Suspense>
  );
}

const ERRORES: Record<string, string> = {
  acceso: "Este mail no tiene acceso al panel. Si trabajás en El Muro, pedí que te sumen.",
  google: "No pudimos entrar con Google. Probá de nuevo.",
  config: "No pudimos leer la planilla para revisar el acceso. Probá de nuevo en un rato.",
};

async function Entrar({ searchParams }: Props) {
  const q = await searchParams;
  const vuelta = vueltaSegura(typeof q.vuelta === "string" ? q.vuelta : "/panel");
  const error = typeof q.error === "string" && ERRORES[q.error] ? q.error : null;
  const s = await leerSesion();
  if (s.estado === "ok" && !error) redirect(vuelta);
  const simulado = loginSimulado();
  const href = `/panel/auth/google?vuelta=${encodeURIComponent(vuelta)}`;
  return (
    <div className="pn-app pn-entrar" id="pn-app">
      {error === "config" ? (
        <div className="pn-banda pn-banda-fija" role="alert">
          <p>{ERRORES.config}</p>
        </div>
      ) : null}
      <main className="pn-main">
        <Encabezado titulo="Entrar al panel" salir={false} />
        <p className="pn-texto">Las reservas, las mesas de cada noche y los días abiertos de El Muro. Solo para el equipo.</p>
        {error && error !== "config" ? (
          <p className="pn-mensaje" role="alert">
            {ERRORES[error]}
          </p>
        ) : null}
        {simulado ? (
          <form action="/panel/auth/google" method="get" className="pn-form pn-entrar-form">
            <input type="hidden" name="vuelta" value={vuelta} />
            <button type="submit" className="pn-boton pn-boton-principal pn-boton-google">
              {error === "acceso" ? "Entrar con otra cuenta" : "Entrar con Google"}
            </button>
            <div className="pn-simulado">
              <p className="pn-etiqueta">desarrollo · login simulado</p>
              <label htmlFor="email-simulado">Mail con el que entrás</label>
              <input id="email-simulado" name="email" type="email" defaultValue={MAIL_SIMULADO} aria-describedby="simulado-ayuda" />
              <p className="pn-ayuda" id="simulado-ayuda">
                Sin cliente de Google (DATA_SOURCE=local): entra con este mail. Probá otro para ver el aviso de sin acceso.
              </p>
            </div>
          </form>
        ) : (
          <p>
            <a className="pn-boton pn-boton-principal pn-boton-google" href={href}>
              {error === "acceso" ? "Entrar con otra cuenta" : "Entrar con Google"}
            </a>
          </p>
        )}
      </main>
    </div>
  );
}
