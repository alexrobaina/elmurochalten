// 404 dentro del panel, con su layout (sin esto, un 404 bajo /panel sale vacío: hay un layout raíz por grupo).
import Link from "next/link";
import { Header } from "@/components/panel/Header";

export const metadata = { title: "No encontrada" };

export default function NotFoundView() {
  return (
    <div className="pn-app">
      <main className="pn-main">
        <Header title="Esta pantalla no existe" signOut={false} />
        <p className="pn-texto">El link está mal escrito o la pantalla ya no está.</p>
        <p>
          <Link className="pn-boton pn-boton-principal" href="/panel">
            Ir a Hoy
          </Link>
        </p>
      </main>
    </div>
  );
}
