// Generic form: "Traducir lo que falta" only when the page passes a translator (ANTHROPIC_API_KEY, AD-21 part 3).
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { DISH_SCHEMA, emptyValues, type EntitySchema } from "@/features/content/schema";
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

  it("one tab per enabled language, Spanish first; switched-off ones don't show (AD-9)", () => {
    const tabs = (html: string) => [...html.matchAll(/aria-pressed="(?:true|false)"[^>]*>([A-Z]{2})/g)].map((m) => m[1]);
    expect(tabs(render())).toEqual(["ES", "EN", "FR"]);
    expect(tabs(render({ locales: ["es", "de", "he"] }))).toEqual(["ES", "DE", "HE"]);
    expect(render({ locales: ["es", "en", "fr", "de", "pt", "zh", "ru", "he"] })).toContain("pn-tabs pn-tabs-many");
    // Only Spanish on: the fields without tabs.
    expect(render({ locales: ["es"] })).not.toContain('aria-label="Idioma"');
  });

  it("Idiomas de la web: a checkbox per language in its own words, Spanish fixed", () => {
    const schema: EntitySchema = { name: "config", label: "Idiomas", fields: [{ name: "idiomas", label: "Idiomas de la web", type: "locales" }] };
    const html = render({ schema, initial: { idiomas: "es,en,de" } });
    for (const name of ["Español", "English", "Français", "Deutsch", "中文", "עברית"]) expect(html).toContain(name);
    expect((html.match(/type="checkbox"/g) ?? []).length).toBe(8);
    expect((html.match(/checked=""/g) ?? []).length).toBe(3);
    expect((html.match(/disabled=""/g) ?? []).length).toBe(1);
  });

  it("an optional select with `empty`: that choice first, selected when the value is empty", () => {
    const schema: EntitySchema = { name: "t", label: "Mesa", fields: [{ name: "foto", label: "Foto de la mesa", type: "select", options: "photos", empty: "Sin foto", placeholder: "Elegí una foto" }] };
    const html = render({ schema, initial: { foto: "" }, options: { photos: [{ value: "salon", label: "El salón" }] } });
    expect(html).toContain('<option value="" selected="">Sin foto</option>');
    expect(html).toContain('<option value="salon">El salón</option>');
    expect(html).not.toContain("Elegí una foto");
  });

  it("warnings: the callback's texts above the submit button", () => {
    const html = render({ warnings: (v) => (v.nombre_es === "Locro" ? ["La mesa web más grande es para 4."] : []) });
    expect(html).toContain('<ul class="pn-warnings" aria-live="polite"><li>La mesa web más grande es para 4.</li></ul>');
    expect(html.indexOf("pn-warnings")).toBeLessThan(html.indexOf('type="submit"'));
  });
});
