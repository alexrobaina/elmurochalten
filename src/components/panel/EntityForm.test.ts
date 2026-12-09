// Generic form: "Traducir lo que falta" only when the page passes a translator (ANTHROPIC_API_KEY, AD-21 part 3).
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { DISH_SCHEMA, emptyValues } from "@/features/content/schema";
import { EntityForm } from "./EntityForm";

const render = (p: Partial<Parameters<typeof EntityForm>[0]> = {}) =>
  renderToStaticMarkup(
    createElement(EntityForm, {
      schema: DISH_SCHEMA,
      initial: { ...emptyValues(DISH_SCHEMA), nombre_es: "Locro" },
      photoUpload: false,
      sending: false,
      submitLabel: "Guardar",
      onSubmit: () => {},
      onPhotoError: () => {},
      ...p,
    }),
  );

describe("EntityForm", () => {
  it("without onTranslate: no Traducir lo que falta", () => {
    expect(render()).not.toContain("Traducir lo que falta");
  });

  it("with onTranslate and localized fields: the button, above the language tabs", () => {
    const html = render({ onTranslate: async () => ({ ok: true, data: {}, skipped: [] }) });
    expect(html).toContain("Traducir lo que falta");
    expect(html.indexOf("Traducir lo que falta")).toBeLessThan(html.indexOf('aria-label="Idioma"'));
  });
});
