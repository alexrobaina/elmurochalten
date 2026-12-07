"use client";
// El POST de la página de la reserva: un solo toque en "Cancelar reserva" (AD-5). Funciona sin JS.
import { useActionState, useEffect, useRef } from "react";
import type { CancelFormState } from "@/app/actions";

type CancelTexts = Record<"cancel" | "cancelling" | "cancelOk" | "cancelled" | "past" | "invalid" | "error" | "other", string>;

type Props = {
  action: (previous: CancelFormState, form: FormData) => Promise<CancelFormState>;
  id: string;
  signature: string;
  texts: CancelTexts;
  otherHref: string;
  /** Solo una reserva vigente muestra el botón. */
  current: boolean;
  /** Lo que muestra el GET (la reserva o el mensaje de su estado). */
  children: React.ReactNode;
  /** Las otras acciones de la reserva vigente (WhatsApp, cómo llegar). */
  actions?: React.ReactNode;
};

export function CancelBooking({ action, id, signature, texts: t, otherHref, current, children, actions }: Props) {
  const [status, send, sending] = useActionState(action, { status: "inicial" });
  const refMsg = useRef<HTMLParagraphElement>(null);
  useEffect(() => {
    if (status.status !== "inicial") refMsg.current?.focus();
  }, [status]);

  if (status.status === "cancelada") {
    return (
      <div className="rv-fin">
        <p className="rv-msg" tabIndex={-1} ref={refMsg} role="status">
          {t.cancelOk}
        </p>
        <a className="rv-link" href={otherHref}>
          {t.other}
        </a>
      </div>
    );
  }

  const error =
    status.status === "error"
      ? status.error === "ya_cancelada"
        ? t.cancelled
        : status.error === "pasada"
          ? t.past
          : status.error === "link_invalido"
            ? t.invalid
            : t.error
      : "";

  if (!current) return <>{children}</>;

  return (
    <>
      {children}
      <form action={send} className="rv-form">
        <input type="hidden" name="id" value={id} />
        <input type="hidden" name="f" value={signature} />
        {error && (
          <p className="rv-msg rv-err" tabIndex={-1} ref={refMsg} role="alert">
            {error}
          </p>
        )}
        <div className="rv-acc">
          <button type="submit" className="rv-cancelar" disabled={sending}>
            {sending ? t.cancelling : t.cancel}
          </button>
          {actions}
        </div>
      </form>
    </>
  );
}
