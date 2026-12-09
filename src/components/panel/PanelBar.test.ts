// Panel bar: Carta, Textos and Ajustes only for whoever edits the content (carta_emails, AD-21).
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { PanelBar } from "./PanelBar";

const render = (p: Parameters<typeof PanelBar>[0]) => renderToStaticMarkup(createElement(PanelBar, p));

describe("PanelBar", () => {
  it("without content permission: no Carta, Textos nor Ajustes", () => {
    const html = render({ current: "today", hasNotices: false, menu: false });
    expect(html).toContain('href="/panel/semana"');
    expect(html).not.toContain('href="/panel/carta"');
    expect(html).not.toContain('href="/panel/textos"');
    expect(html).not.toContain('href="/panel/ajustes"');
  });

  it("with it: seven tabs, Ajustes last and current on its screen", () => {
    const html = render({ current: "settings", hasNotices: true, menu: true });
    expect(html.match(/<li>/g)?.length).toBe(7);
    expect(html).toContain('<a aria-current="page" href="/panel/ajustes">Ajustes</a>');
    expect(html.indexOf('href="/panel/ajustes"')).toBeGreaterThan(html.indexOf('href="/panel/textos"'));
  });

  it("with it: both, and aria-current on Textos when it's the screen", () => {
    const html = render({ current: "texts", hasNotices: false, menu: true });
    expect(html).toContain('href="/panel/carta"');
    expect(html).toContain('<a aria-current="page" href="/panel/textos">Textos</a>');
    expect(html).toContain('<a href="/panel/carta">Carta</a>');
  });
});
