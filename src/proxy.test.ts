// Matriz "Idioma por ruta": ruta desconocida → not-found del idioma, con 404 y el HTML de esa página.
import { afterEach, describe, expect, it, vi } from "vitest";
import { renderToStaticMarkup } from "react-dom/server";
import { NextRequest } from "next/server";

vi.mock("@/lib/fonts", () => ({ sources: "f" }));
vi.mock("@/lib/intro", () => ({ scriptIntro: "" }));

const { proxy } = await import("./proxy");
const { Root } = await import("@/components/Root");

afterEach(() => vi.unstubAllGlobals());

describe("rutas desconocidas", () => {
  for (const [path, destination] of [
    ["/xyz", "/no-encontrada"],
    ["/en/abc", "/en/no-encontrada"],
    ["/fr/x/y", "/fr/no-encontrada"],
  ] as const) {
    it(`${path} → ${destination} con 404`, async () => {
      const fetch = vi.fn(async () => new Response(`<html lang="x">${destination}</html>`, { status: 200 }));
      vi.stubGlobal("fetch", fetch);
      const r = await proxy(new NextRequest(`https://elmuro.test${path}`));
      expect(String((fetch.mock.calls[0] as unknown[])[0])).toBe(`https://elmuro.test${destination}`);
      expect(r.status).toBe(404);
      expect(await r.text()).toContain(destination);
    });
  }

  it("la propia página de not-found pasa de largo (sin bucle)", async () => {
    const fetch = vi.fn();
    vi.stubGlobal("fetch", fetch);
    await proxy(new NextRequest("https://elmuro.test/no-encontrada", { headers: { "x-el-muro-no-encontrada": "1" } }));
    expect(fetch).not.toHaveBeenCalled();
  });
});

describe("<html lang> por idioma", () => {
  it.each(["es", "en", "fr"] as const)("%s", (locale) => {
    expect(renderToStaticMarkup(Root({ locale, children: null }))).toContain(`<html lang="${locale}"`);
  });
});

describe("matcher del proxy", async () => {
  const { unstable_doesMiddlewareMatch } = await import("next/experimental/testing/server");
  const { config } = await import("./proxy");
  const matches = (url: string) => unstable_doesMiddlewareMatch({ config, url });

  it.each(["/", "/en", "/fr", "/img/x.avif", "/_next/static/a.js", "/og.jpg", "/favicon.svg", "/robots.txt", "/sitemap.xml"])(
    "no pasa por el proxy: %s",
    (url) => expect(matches(url)).toBe(false),
  );

  it.each(["/reserva/01JDQ8Z6V3X9K2M4N5P6Q7R8S9?f=abc", "/en/reserva/01JDQ8Z6V3X9K2M4N5P6Q7R8S9", "/fr/reserva/01JDQ8Z6V3X9K2M4N5P6Q7R8S9?f=x"])(
    "la página de la reserva no pasa por el proxy: %s",
    (url) => expect(matches(url)).toBe(false),
  );

  it.each(["/panel", "/panel/semana", "/panel/auth/callback?code=x", "/panel/no-existe"])("el panel no pasa por el proxy: %s", (url) =>
    expect(matches(url)).toBe(false),
  );

  it.each(["/xyz", "/en/abc", "/reserva", "/reserva/a/b", "/de/reserva/x", "/panelx", "/en/panel"])("pasa por el proxy: %s", (url) => expect(matches(url)).toBe(true));
});
