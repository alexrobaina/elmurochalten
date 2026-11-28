import { Suspense } from "react";
import { MarcoReserva, PaginaReserva } from "@/components/PaginaReserva";
import { metadataReserva } from "@/lib/metadata";

// Página de la reserva, desde el link del mail (linkCancelacion). El id y la firma son datos de la
// petición: se leen dentro de <Suspense> (cacheComponents).
export const metadata = metadataReserva("es");

type Props = { params: Promise<{ id: string }>; searchParams: Promise<Record<string, string | string[] | undefined>> };

export default function Page({ params, searchParams }: Props) {
  return (
    <Suspense fallback={<MarcoReserva idioma="es" />}>
      {Promise.all([params, searchParams]).then(([{ id }, sp]) => (
        <PaginaReserva idioma="es" id={id} firma={typeof sp.f === "string" ? sp.f : ""} />
      ))}
    </Suspense>
  );
}
