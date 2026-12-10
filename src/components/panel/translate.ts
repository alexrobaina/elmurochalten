// "Traducir lo que falta" for the panel forms (AD-21, part 3): calls the shared server action and turns its answer into
// what EntityForm shows. Not through `execute`, whose band says "No pudimos guardar": an expired session raises the
// session banner and Config down the error band, like the other screens; everything else is a note under the button.
import { useCallback } from "react";
import { translateAction, type TranslateActionError, type TranslateKind } from "@/app/(panel)/panel/translate-actions";
import type { Values } from "@/features/content/schema";
import type { Locale } from "@/lib/i18n";
import type { TranslateOutcome } from "./EntityForm";
import { usePanel } from "./PanelClient";
import { ERROR_BANNER, SESSION_BANNER } from "./texts";

export const TRANSLATE_FAILED = "No pudimos traducir ahora. Probá de nuevo o escribilo a mano.";

export function translateErrorText(error: TranslateActionError): string {
  switch (error) {
    case "nothing_to_translate":
      return "No hay nada que traducir.";
    case "translate_unavailable":
      return "La traducción automática no está configurada. Escribilo a mano o avisale a Lenga.";
    case "no_access":
      return "Tu mail no tiene acceso para editar la carta ni los textos.";
    case "session_expired":
      return "Se cerró la sesión. Entrá de nuevo para traducir.";
    case "invalid_data":
      return "Revisá el español: hay un texto demasiado largo.";
    case "service_unavailable":
      return "No pudimos traducir ahora.";
    default:
      return TRANSLATE_FAILED;
  }
}

/** The form's `onTranslate` for an entity kind (`section`, `dish`, `text:<key>`). */
export function useTranslate(): (kind: TranslateKind) => (values: Values, locales: readonly Locale[]) => Promise<TranslateOutcome> {
  const { showBanner } = usePanel();
  return useCallback(
    (kind: TranslateKind) => async (values: Values, locales: readonly Locale[]) => {
      try {
        const r = await translateAction(kind, values, locales);
        if (r.ok) return { ok: true, data: r.data.values, skipped: r.data.skipped };
        if (r.error === "session_expired") showBanner({ type: "session", text: SESSION_BANNER });
        else if (r.error === "service_unavailable") showBanner({ type: "error", text: ERROR_BANNER });
        return { ok: false, message: translateErrorText(r.error) };
      } catch {
        // Offline or the server didn't answer: the form stays as it was.
        return { ok: false, message: TRANSLATE_FAILED };
      }
    },
    [showBanner],
  );
}
