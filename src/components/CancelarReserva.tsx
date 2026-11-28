"use client";
// El POST de la página de la reserva: un solo toque en "Cancelar reserva" (AD-5). Funciona sin JS.
import { useActionState, useEffect, useRef } from "react";
import type { EstadoCancelacion } from "@/app/acciones";

type Textos = Record<"cancelar" | "cancelando" | "cancelOk" | "cancelada" | "pasada" | "invalido" | "error" | "otra", string>;

type Props = {
  accion: (previo: EstadoCancelacion, form: FormData) => Promise<EstadoCancelacion>;
  id: string;
  firma: string;
  textos: Textos;
  hrefOtra: string;
  /** Solo una reserva vigente muestra el botón. */
  vigente: boolean;
  /** Lo que muestra el GET (la reserva o el mensaje de su estado). */
  children: React.ReactNode;
  /** Las otras acciones de la reserva vigente (WhatsApp, cómo llegar). */
  acciones?: React.ReactNode;
};

export function CancelarReserva({ accion, id, firma, textos: t, hrefOtra, vigente, children, acciones }: Props) {
  const [estado, enviar, enviando] = useActionState(accion, { estado: "inicial" });
  const refMsg = useRef<HTMLParagraphElement>(null);
  useEffect(() => {
    if (estado.estado !== "inicial") refMsg.current?.focus();
  }, [estado]);

  if (estado.estado === "cancelada") {
    return (
      <div className="rv-fin">
        <p className="rv-msg" tabIndex={-1} ref={refMsg} role="status">
          {t.cancelOk}
        </p>
        <a className="rv-link" href={hrefOtra}>
          {t.otra}
        </a>
      </div>
    );
  }

  const error =
    estado.estado === "error"
      ? estado.error === "ya_cancelada"
        ? t.cancelada
        : estado.error === "pasada"
          ? t.pasada
          : estado.error === "link_invalido"
            ? t.invalido
            : t.error
      : "";

  if (!vigente) return <>{children}</>;

  return (
    <>
      {children}
      <form action={enviar} className="rv-form">
        <input type="hidden" name="id" value={id} />
        <input type="hidden" name="f" value={firma} />
        {error && (
          <p className="rv-msg rv-err" tabIndex={-1} ref={refMsg} role="alert">
            {error}
          </p>
        )}
        <div className="rv-acc">
          <button type="submit" className="rv-cancelar" disabled={enviando}>
            {enviando ? t.cancelando : t.cancelar}
          </button>
          {acciones}
        </div>
      </form>
    </>
  );
}
