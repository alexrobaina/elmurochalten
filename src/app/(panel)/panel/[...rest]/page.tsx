// Any unknown route under /panel: the panel's not-found (with its layout and a 404 status).
import { notFound } from "next/navigation";

export default function PanelCatchAll() {
  notFound();
}
