// Claude translator (AD-21, part 3) with the SDK mocked: the request (model, structured output with low effort, no
// thinking settings, bounded tokens, timeout and one retry) and every failure mapped to translate_failed.
import { beforeEach, describe, expect, it, vi } from "vitest";

const sdk = vi.hoisted(() => ({ parse: vi.fn(), options: [] as unknown[] }));
vi.mock("@anthropic-ai/sdk", () => ({
  default: class {
    messages = { parse: sdk.parse };
    constructor(options: unknown) {
      sdk.options.push(options);
    }
  },
}));

const { claudeTranslator, MODEL, SYSTEM_PROMPT, answerSchema } = await import("./claude");

const request = {
  fields: [
    { column: "nombre", es: "Locro", max: 80, rules: ["Do not use asterisks."], targets: ["en" as const, "fr" as const] },
    { column: "descripcion", es: "Con zapallo", max: 280, rules: [], targets: ["fr" as const] },
  ],
  targets: ["en" as const, "fr" as const],
};
const answer = { nombre_en: "Locro stew", nombre_fr: "Locro", descripcion_fr: "Au potiron" };

beforeEach(() => {
  sdk.parse.mockReset();
  sdk.options.length = 0;
});

describe("claudeTranslator", () => {
  it("asks Claude for a structured answer with one key per requested column", async () => {
    sdk.parse.mockResolvedValue({ stop_reason: "end_turn", parsed_output: answer, usage: { input_tokens: 300, output_tokens: 40 } });
    const r = await claudeTranslator("sk-test").translate(request);
    expect(r).toEqual({ ok: true, data: answer });
    expect(sdk.options[0]).toEqual({ apiKey: "sk-test", timeout: 30_000, maxRetries: 1 });
    const params = sdk.parse.mock.calls[0][0];
    expect(params.model).toBe(MODEL);
    expect(MODEL).toBe("claude-opus-5-5");
    expect(params.max_tokens).toBeLessThanOrEqual(8192);
    expect(params.output_config.effort).toBe("low");
    expect(params.output_config.format).toBeDefined();
    expect(params.output_config.format.type).toBe("json_schema");
    expect(params).not.toHaveProperty("thinking");
    expect(JSON.stringify(params)).not.toContain("budget_tokens");
    expect(params.system).toBe(SYSTEM_PROMPT);
    expect(SYSTEM_PROMPT).toContain("El Chaltén");
    expect(SYSTEM_PROMPT).toContain('"vous"');
    expect(params.messages).toHaveLength(1);
    expect(params.messages[0].content).toContain('"spanish": "Locro"');
  });

  it("the schema has only each field's missing columns (no descripcion_en: it is already written)", () => {
    expect(Object.keys(answerSchema(request).shape)).toEqual(["nombre_en", "nombre_fr", "descripcion_fr"]);
  });

  it("cut by max_tokens: translate_failed", async () => {
    sdk.parse.mockResolvedValue({ stop_reason: "max_tokens", parsed_output: answer });
    expect(await claudeTranslator("sk-test").translate(request)).toEqual({ ok: false, error: "translate_failed" });
  });

  it("parsed_output null: translate_failed", async () => {
    sdk.parse.mockResolvedValue({ stop_reason: "end_turn", parsed_output: null });
    expect(await claudeTranslator("sk-test").translate(request)).toEqual({ ok: false, error: "translate_failed" });
  });

  it("a refusal: translate_failed", async () => {
    sdk.parse.mockResolvedValue({ stop_reason: "refusal", parsed_output: { nombre_en: "", nombre_fr: "" } });
    expect(await claudeTranslator("sk-test").translate(request)).toEqual({ ok: false, error: "translate_failed" });
  });

  it("API error or timeout: translate_failed, never throws", async () => {
    sdk.parse.mockRejectedValue(new Error("Request timed out."));
    expect(await claudeTranslator("sk-test").translate(request)).toEqual({ ok: false, error: "translate_failed" });
  });

  it("nothing requested: no call", async () => {
    expect(await claudeTranslator("sk-test").translate({ fields: [], targets: ["en"] })).toEqual({ ok: true, data: {} });
    expect(await claudeTranslator("sk-test").translate({ fields: [{ ...request.fields[0], targets: [] }], targets: [] })).toEqual({ ok: true, data: {} });
    expect(sdk.parse).not.toHaveBeenCalled();
  });
});
