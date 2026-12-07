// Cualquier ruta desconocida bajo /panel: el not-found del panel (con su layout y estado 404).
import { notFound } from "next/navigation";

export default function PanelCatchAll() {
  notFound();
}
