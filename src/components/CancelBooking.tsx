"use client";
// The booking page's POST: a single tap on "Cancelar reserva" (AD-5). Works without JS.
import { useActionState, useEffect, useRef } from "react";
import type { CancelFormState } from "@/app/actions";

type CancelTexts = Record<"cancel" | "cancelling" | "cancelOk" | "cancelled" | "past" | "invalid" | "error" | "other", string>;

type Props = {
  action: (previous: CancelFormState, form: FormData) => Promise<CancelFormState>;
  id: string;
  signature: string;
  texts: CancelTexts;
  otherHref: string;
  /** Only an active booking shows the button. */
  current: boolean;
  /** What the GET shows (the booking or its status message). */
  children: React.ReactNode;
  /** The active booking's other actions (WhatsApp, directions). */
  actions?: React.ReactNode;
};

export function CancelBooking({ action, id, signature, texts: t, otherHref, current, children, actions }: Props) {
  const [status, send, sending] = useActionState(action, { status: "idle" });
  const refMsg = useRef<HTMLParagraphElement>(null);
  useEffect(() => {
    if (status.status !== "idle") refMsg.current?.focus();
  }, [status]);

  if (status.status === "cancelled") {
    return (
      <div className="rv-done">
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
      ? status.error === "already_cancelled"
        ? t.cancelled
        : status.error === "past"
          ? t.past
          : status.error === "invalid_link"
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
          <button type="submit" className="rv-cancel" disabled={sending}>
            {sending ? t.cancelling : t.cancel}
          </button>
          {actions}
        </div>
      </form>
    </>
  );
}
