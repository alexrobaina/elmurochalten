// "Locale by route" matrix: unknown route → the locale's not-found, with a 404 and that page's HTML.
import { afterEach, describe, expect, it, vi } from "vitest";
import { renderToStaticMarkup } from "react-dom/server";
import { NextRequest } from "next/server";

vi.mock("@/lib/fonts", () => ({ fontVariables: "f" }));
vi.mock("@/lib/intro", () => ({ scriptIntro: "" }));

const { proxy } = await import("./proxy");
const { Root } = await import("@/components/Root");

afterEach(() => vi.unstubAllGlobals());

describe("unknown routes", () => {
  for (const [path, destination] of [
    ["/xyz", "/no-encontrada"],
    ["/en/abc", "/en/no-encontrada"],
    ["/fr/x/y", "/fr/no-encontrada"],
    ["/de/abc", "/de/no-encontrada"],
    ["/zh/x", "/zh/no-encontrada"],
    ["/he/x/y", "/he/no-encontrada"],
  ] as const) {
    it(`${path} → ${destination} with 404`, async () => {
      const fetch = vi.fn(async () => new Response(`<html lang="x">${destination}</html>`, { status: 200 }));
      vi.stubGlobal("fetch", fetch);
      const r = await proxy(new NextRequest(`https://elmuro.test${path}`));
      expect(String((fetch.mock.calls[0] as unknown[])[0])).toBe(`https://elmuro.test${destination}`);
      expect(r.status).toBe(404);
      expect(await r.text()).toContain(destination);
    });
  }

  it("the not-found page itself passes through (no loop)", async () => {
    const fetch = vi.fn();
    vi.stubGlobal("fetch", fetch);
    await proxy(new NextRequest("https://elmuro.test/no-encontrada", { headers: { "x-el-muro-not-found": "1" } }));
    expect(fetch).not.toHaveBeenCalled();
  });
});

describe("<html lang> per locale", () => {
  it.each(["es", "en", "fr", "de", "ru"] as const)("%s", (locale) => {
    expect(renderToStaticMarkup(Root({ locale, children: null }))).toContain(`<html lang="${locale}" dir="ltr"`);
  });
});

describe("proxy matcher", async () => {
  const { unstable_doesMiddlewareMatch } = await import("next/experimental/testing/server");
  const { config } = await import("./proxy");
  const matches = (url: string) => unstable_doesMiddlewareMatch({ config, url });

  it.each(["/", "/en", "/fr", "/de", "/pt", "/zh", "/ru", "/he", "/img/x.avif", "/uploads-local/carta/locro/01JDQ8Z6V3X9K2M4N5P6Q7R8S9-480.avif", "/_next/static/a.js", "/og.jpg", "/favicon.svg", "/robots.txt", "/sitemap.xml"])(
    "skips the proxy: %s",
    (url) => expect(matches(url)).toBe(false),
  );

  it.each(["/reserva/01JDQ8Z6V3X9K2M4N5P6Q7R8S9?f=abc", "/en/reserva/01JDQ8Z6V3X9K2M4N5P6Q7R8S9", "/fr/reserva/01JDQ8Z6V3X9K2M4N5P6Q7R8S9?f=x", "/he/reserva/01JDQ8Z6V3X9K2M4N5P6Q7R8S9?f=x"])(
    "the booking page skips the proxy: %s",
    (url) => expect(matches(url)).toBe(false),
  );

  it.each(["/panel", "/panel/semana", "/panel/auth/callback?code=x", "/panel/no-existe"])("the panel skips the proxy: %s", (url) =>
    expect(matches(url)).toBe(false),
  );

  it.each(["/xyz", "/en/abc", "/reserva", "/reserva/a/b", "/xx/reserva/x", "/panelx", "/en/panel"])("goes through the proxy: %s", (url) => expect(matches(url)).toBe(true));
});
