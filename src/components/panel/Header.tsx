// Encabezado de cada pantalla del panel: la marca chica, el título y "Salir" (un POST).
export function Header({ title, signOut = true }: { title: string; signOut?: boolean }) {
  return (
    <header className="pn-cabeza">
      <div className="pn-cabeza-fila">
        <p className="pn-etiqueta pn-marca-panel">el muro · panel</p>
        {signOut ? (
          <form action="/panel/salir" method="post">
            <button type="submit" className="pn-salir">
              Salir
            </button>
          </form>
        ) : null}
      </div>
      <h1>{title}</h1>
    </header>
  );
}

/** Lo que se ve mientras la página verifica la sesión y lee la planilla. */
export function Loading({ title }: { title: string }) {
  return (
    <div className="pn-app">
      <main className="pn-main" aria-busy="true">
        <Header title={title} signOut={false} />
        <p className="pn-cargando">Cargando…</p>
      </main>
    </div>
  );
}

/** Banda fija de error cuando la planilla (o Config) no responde al abrir una pantalla. */
export function ReadBanner() {
  return (
    <div className="pn-banda pn-banda-fija" role="alert">
      <p>No pudimos leer la planilla. Probá de nuevo en un rato.</p>
      <a className="pn-banda-accion" href="">
        Probá de nuevo
      </a>
    </div>
  );
}
