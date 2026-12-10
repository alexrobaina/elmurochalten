// A switched-off language (AD-9): its not-found page speaks Spanish and links to `/`, the booking page keeps the
// booking's language but its logo goes to `/`, and its metadata carries no canonical or hreflang.
import { isValidElement, type ReactElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { beforeEach, describe, expect, it, vi } from "vitest";
import type { Locale } from "@/lib/i18n";

const enabled = vi.hoisted(() => ({ locales: ["es", "en", "fr"] as Locale[] }));
vi.mock("@/lib/locales", () => ({ loadEnabledLocales: async () => enabled.locales }));
vi.mock("@/app/actions", () => ({ book: async () => ({}), cancel: async () => ({}) }));
vi.mock("@/lib/fonts", () => ({ fontVariables: "f" }));
vi.mock("@/lib/fonts-he", () => ({ hebrewFontVariables: "h" }));
vi.mock("@/lib/intro", () => ({ scriptIntro: "" }));

const { LocaleNotFound, LocaleBooking, localeMetadata } = await import("./LocalePages");
const { NotFoundView } = await import("./NotFoundView");

beforeEach(() => void (enabled.locales = ["es", "en", "fr"]));

/** LocaleNotFound returns <NotFoundView>, an async component: resolved by hand to render it. */
async function notFoundHtml(locale: Locale) {
  const el = (await LocaleNotFound({ locale })) as ReactElement<Parameters<typeof NotFoundView>[0]>;
  return renderToStaticMarkup(await NotFoundView(el.props));
}

describe("German switched off", () => {
  it("/de/no-encontrada: Spanish text, lang es, links to /", async () => {
    const html = await notFoundHtml("de");
    expect(html).toContain("Esta página");
    expect(html).toContain('lang="es"');
    expect(html).toContain('href="/"');
    expect(html).not.toContain('href="/de"');
  });

  it("German on: in German, linking to /de", async () => {
    enabled.locales = ["es", "en", "fr", "de"];
    const html = await notFoundHtml("de");
    expect(html).toContain("Diese Seite");
    expect(html).toContain('href="/de"');
  });

  it("the booking page while loading: in German (the booking's language), the logo to /", async () => {
    const el = (await LocaleBooking({ locale: "de", params: Promise.resolve({ id: "x" }), searchParams: Promise.resolve({}) })) as ReactElement<{ fallback: ReactElement }>;
    expect(isValidElement(el.props.fallback)).toBe(true);
    const html = renderToStaticMarkup(el.props.fallback);
    expect(html).toContain("Ihre Reservierung");
    expect(html).toContain('href="/"');
    enabled.locales = ["es", "de"];
    const on = (await LocaleBooking({ locale: "de", params: Promise.resolve({ id: "x" }), searchParams: Promise.resolve({}) })) as ReactElement<{ fallback: ReactElement }>;
    expect(renderToStaticMarkup(on.props.fallback)).toContain('href="/de"');
  });

  it("metadata: no canonical or hreflang while off; the usual ones while on", async () => {
    expect((await localeMetadata("de")()).alternates).toEqual({});
    enabled.locales = ["es", "de"];
    expect((await localeMetadata("de")()).alternates).toEqual({ canonical: "/de", languages: { es: "/", de: "/de", "x-default": "/" } });
  });
});
