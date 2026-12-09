// What the panel can edit (decision of 09/12/2026): only texts seen on the page. Booking form, confirmation, WhatsApp and
// mail templates, accessibility and SEO texts never get in.
import { describe, expect, it } from "vitest";
import { dictionaries } from "./dictionaries";
import { EDITABLE_KEYS, TEXT_GROUPS, isEditableKey } from "./editable-texts";

const EXCLUDED = [/^w\./, /^e\./, /^t\./, /^rv\./, /^wa\./, /^meta\./, /\.aria$/, /^skip$/, /^load\./, /^nf\./, /^menu\./, /^nav\./, /^ov\./, /^lang\./];
// Visible but out of the decision: accessibility labels of the carousel and the menu index, credits and photo notes.
const ALSO_EXCLUDED = ["c.indice", "p.reg", "p.ant", "p.sig", "ref", "refs", "ft.web", "ft.credits", "ft.creditsRef", "mo.foto", "cur.ver"];

describe("editable texts", () => {
  it("every key exists in the dictionary, once", () => {
    for (const k of EDITABLE_KEYS) expect(dictionaries.es[k], k).toBeDefined();
    expect(new Set(EDITABLE_KEYS).size).toBe(EDITABLE_KEYS.length);
  });

  it("no excluded key gets in: form, confirmation, WhatsApp/mail, accessibility, SEO", () => {
    const leaked = EDITABLE_KEYS.filter((k) => EXCLUDED.some((r) => r.test(k)) || ALSO_EXCLUDED.includes(k));
    expect(leaked).toEqual([]);
    for (const k of Object.keys(dictionaries.es)) if (EXCLUDED.some((r) => r.test(k))) expect(isEditableKey(k), k).toBe(false);
  });

  it("the page's blocks, in order, with every r.* key of the booking block", () => {
    expect(TEXT_GROUPS.map((g) => g.id)).toEqual(["hero", "manifesto", "day", "menu", "place", "facts", "where", "booking", "footer"]);
    const rKeys = Object.keys(dictionaries.es).filter((k) => k.startsWith("r."));
    expect(TEXT_GROUPS.find((g) => g.id === "booking")!.keys.map((k) => k.key).sort()).toEqual(rKeys.sort());
    expect(EDITABLE_KEYS.length).toBeGreaterThan(55);
    for (const g of TEXT_GROUPS) for (const k of g.keys) expect(k.label.trim(), k.key).not.toBe("");
  });

  it("isEditableKey: only listed keys", () => {
    expect(isEditableKey("h.lede")).toBe(true);
    expect(isEditableKey("w.grupo")).toBe(false);
    expect(isEditableKey("meta.title")).toBe(false);
    expect(isEditableKey("nope")).toBe(false);
    expect(isEditableKey(3)).toBe(false);
  });
});
