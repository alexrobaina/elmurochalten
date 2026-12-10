// Development translator (DATA_SOURCE=local with ANTHROPIC_API_KEY=local-fake, on a development machine only): it
// prefixes each target language's code ("EN · ", "DE · ", "HE · "…) to the Spanish text without calling any API, to try the panel's "Traducir lo que falta".
import type { TranslationRequest, TranslationResult, Translator } from "@/features/translate/port";

export const FAKE_KEY = "local-fake";

export function fakeTranslator(): Translator {
  return {
    async translate(request: TranslationRequest): Promise<TranslationResult> {
      const data: Record<string, string> = {};
      for (const f of request.fields) for (const l of f.targets) data[`${f.column}_${l}`] = `${l.toUpperCase()} · ${f.es}`;
      return { ok: true, data };
    },
  };
}
