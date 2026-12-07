// 404 inside the panel, with its layout (without it, a 404 under /panel comes out empty: one root layout per group).
import Link from "next/link";
import { Header } from "@/components/panel/Header";

export const metadata = { title: "No encontrada" };

export default function NotFoundView() {
  return (
    <div className="pn-app">
      <main className="pn-main">
        <Header title="Esta pantalla no existe" signOut={false} />
        <p className="pn-text">El link está mal escrito o la pantalla ya no está.</p>
        <p>
          <Link className="pn-button pn-button-main" href="/panel">
            Ir a Hoy
          </Link>
        </p>
      </main>
    </div>
  );
}
