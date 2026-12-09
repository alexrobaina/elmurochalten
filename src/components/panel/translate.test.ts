// Panel notes for "Traducir lo que falta": each error with its own text.
import { describe, expect, it, vi } from "vitest";

vi.mock("@/app/(panel)/panel/translate-actions", () => ({ translateAction: vi.fn() }));
const { translateErrorText, TRANSLATE_FAILED } = await import("./translate");

describe("translateErrorText", () => {
  it("specific texts", () => {
    expect(translateErrorText("no_access")).toBe("Tu mail no tiene acceso para editar la carta ni los textos.");
    expect(translateErrorText("translate_unavailable")).toContain("no está configurada");
    expect(translateErrorText("session_expired")).toContain("Se cerró la sesión");
    expect(translateErrorText("invalid_data")).toBe("Revisá el español: hay un texto demasiado largo.");
    expect(translateErrorText("nothing_to_translate")).toBe("No hay nada que traducir.");
  });

  it("the API failing: try again or write it by hand", () => {
    expect(translateErrorText("translate_failed")).toBe(TRANSLATE_FAILED);
    expect(TRANSLATE_FAILED).toBe("No pudimos traducir ahora. Probá de nuevo o escribilo a mano.");
  });
});
