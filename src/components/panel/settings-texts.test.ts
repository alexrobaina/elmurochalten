// Ajustes error texts: a busy lock and the invalid data cases say what happened, not the generic band.
import { describe, expect, it } from "vitest";
import { fieldErrors, settingsErrorText } from "./settings-texts";

describe("settingsErrorText", () => {
  it("busy_retry: a booking is being saved", () => {
    expect(settingsErrorText("busy_retry")).toBe("Justo se está guardando una reserva. Probá de nuevo en unos segundos.");
  });

  it("invalid_data: duplicates, a shared table without photo and the fields by name", () => {
    expect(settingsErrorText("invalid_data", { fields: ["hora"], reason: "duplicate" })).toBe("Esa hora ya está.");
    expect(settingsErrorText("invalid_data", { fields: ["id"], reason: "duplicate" })).toBe("Ya hay una mesa con ese número. Elegí otro.");
    expect(settingsErrorText("invalid_data", { fields: ["foto"] })).toBe("Una mesa compartida necesita foto.");
    expect(settingsErrorText("invalid_data", { fields: ["max_personas", "foto"] })).toBe("Revisá 2 datos: máximo de personas y foto.");
    expect(settingsErrorText("invalid_data", { fields: ["tolerancia_min"] })).toBe("Revisá el dato: tolerancia.");
    expect(settingsErrorText("invalid_data")).toBe("Revisá los datos.");
  });

  it("fieldErrors: the text under each flagged field", () => {
    expect(fieldErrors({ fields: ["hora"], reason: "duplicate" })).toEqual({ hora: "Esa hora ya está." });
    expect(fieldErrors({ fields: ["max_personas", "foto"] })).toEqual({ max_personas: "Tiene que ser igual o mayor que el mínimo.", foto: "Una mesa compartida necesita foto." });
  });
});
