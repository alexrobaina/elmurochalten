// Panel · Entrar (sign-in, AD-8): "Entrar con Google". After login it goes back to the requested screen. On a dev
// machine with no OAuth client, the login is simulated.
import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { Suspense } from "react";
import { Loading, Header } from "@/components/panel/Header";
import { safeReturnTo } from "@/features/panel/session";
import { readSession, simulatedLogin, SIMULATED_EMAIL } from "@/lib/panel/session";

export const metadata: Metadata = { title: "Entrar" };

type Props = { searchParams: Promise<{ vuelta?: string | string[]; error?: string | string[] }> };

export default function Page({ searchParams }: Props) {
  return (
    <Suspense fallback={<Loading title="Entrar al panel" />}>
      <SignIn searchParams={searchParams} />
    </Suspense>
  );
}

const ERRORS: Record<string, string> = {
  acceso: "Este mail no tiene acceso al panel. Si trabajás en El Muro, pedí que te sumen.",
  google: "No pudimos entrar con Google. Probá de nuevo.",
  config: "No pudimos leer la planilla para revisar el acceso. Probá de nuevo en un rato.",
};

async function SignIn({ searchParams }: Props) {
  const q = await searchParams;
  const returnTo = safeReturnTo(typeof q.vuelta === "string" ? q.vuelta : "/panel");
  const error = typeof q.error === "string" && ERRORS[q.error] ? q.error : null;
  const s = await readSession();
  if (s.status === "ok" && !error) redirect(returnTo);
  const simulated = simulatedLogin();
  const href = `/panel/auth/google?vuelta=${encodeURIComponent(returnTo)}`;
  return (
    <div className="pn-app pn-signin" id="pn-app">
      {error === "config" ? (
        <div className="pn-banner pn-banner-fixed" role="alert">
          <p>{ERRORS.config}</p>
        </div>
      ) : null}
      <main className="pn-main">
        <Header title="Entrar al panel" signOut={false} />
        <p className="pn-text">Las reservas, las mesas de cada noche y los días abiertos de El Muro. Solo para el equipo.</p>
        {error && error !== "config" ? (
          <p className="pn-message" role="alert">
            {ERRORS[error]}
          </p>
        ) : null}
        {simulated ? (
          <form action="/panel/auth/google" method="get" className="pn-form pn-signin-form">
            <input type="hidden" name="vuelta" value={returnTo} />
            <button type="submit" className="pn-button pn-button-main pn-button-google">
              {error === "acceso" ? "Entrar con otra cuenta" : "Entrar con Google"}
            </button>
            <div className="pn-simulated">
              <p className="pn-label">desarrollo · login simulado</p>
              <label htmlFor="simulated-email">Mail con el que entrás</label>
              <input id="simulated-email" name="email" type="email" defaultValue={SIMULATED_EMAIL} aria-describedby="simulated-help" />
              <p className="pn-help" id="simulated-help">
                Sin cliente de Google (DATA_SOURCE=local): entra con este mail. Probá otro para ver el aviso de sin acceso.
              </p>
            </div>
          </form>
        ) : (
          <p>
            <a className="pn-button pn-button-main pn-button-google" href={href}>
              {error === "acceso" ? "Entrar con otra cuenta" : "Entrar con Google"}
            </a>
          </p>
        )}
      </main>
    </div>
  );
}
