// Header of each panel screen: the small logo, the title and "Salir" (a POST).
export function Header({ title, signOut = true }: { title: string; signOut?: boolean }) {
  return (
    <header className="pn-head">
      <div className="pn-head-row">
        <p className="pn-label pn-mark-panel">el muro · panel</p>
        {signOut ? (
          <form action="/panel/salir" method="post">
            <button type="submit" className="pn-signout">
              Salir
            </button>
          </form>
        ) : null}
      </div>
      <h1>{title}</h1>
    </header>
  );
}

/** What shows while the page verifies the session and reads the spreadsheet. */
export function Loading({ title }: { title: string }) {
  return (
    <div className="pn-app">
      <main className="pn-main" aria-busy="true">
        <Header title={title} signOut={false} />
        <p className="pn-loading">Cargando…</p>
      </main>
    </div>
  );
}

/** Fixed error banner when the spreadsheet (or Config) doesn't respond on opening a screen. */
export function ReadBanner() {
  return (
    <div className="pn-banner pn-banner-fixed" role="alert">
      <p>No pudimos leer la planilla. Probá de nuevo en un rato.</p>
      <a className="pn-banner-action" href="">
        Probá de nuevo
      </a>
    </div>
  );
}
