// Translator with the Claude API (AD-21, part 3). The only file that imports the Anthropic SDK; it runs only on the
// server (a server action through the container), so the key never reaches the browser. Only the form's Spanish texts
// are sent: never bookings, emails or phone numbers. Lenga's account (ANTHROPIC_API_KEY): a few cents per use.
import Anthropic from "@anthropic-ai/sdk";
import { zodOutputFormat } from "@anthropic-ai/sdk/helpers/zod";
import { z } from "zod/v4";
import type { TranslationRequest, TranslationResult, Translator } from "@/features/translate/port";
import { log } from "@/lib/log";

export const MODEL = "claude-opus-5-5";
/** A form has at most a few short fields: a dish is ~700 characters in two languages. */
const MAX_TOKENS = 4096;
/** Per attempt, with one retry: the person waits ~25 s at worst before "No pudimos traducir ahora". */
const TIMEOUT_MS = 12_000;

const LANGUAGE = { en: "English", fr: "French" } as const;

export const SYSTEM_PROMPT = [
  "You translate the website texts of El Muro, a small mountain restaurant in El Chaltén, Patagonia (Argentina), from Argentine Spanish.",
  "English: natural and warm, the way a native speaker would write a restaurant menu or website, not a word-for-word rendering.",
  'French: natural, addressing the reader as "vous".',
  "Keep proper names and the names of typical dishes as they are (locro, goulash, empanadas, milanesa, guiso); translate the words around them.",
  "Do not invent: translate only what the Spanish says, without adding details, and keep its tone and roughly its length.",
  "Follow each field's rules and never go over its max characters.",
  "Return only the requested fields.",
].join("\n");

/** The answer: one string per missing column of each field (`nombre_en`, `descripcion_fr`…), all required. */
export function answerSchema(request: TranslationRequest) {
  const shape: Record<string, z.ZodString> = {};
  for (const f of request.fields) for (const l of f.targets) shape[`${f.column}_${l}`] = z.string();
  return z.object(shape);
}

export function userMessage(request: TranslationRequest): string {
  const fields = request.fields.map((f) => ({
    column: f.column,
    spanish: f.es,
    translate_into: f.targets.map((l) => `${LANGUAGE[l]} (key "${f.column}_${l}")`),
    max_characters: f.max,
    rules: f.rules,
  }));
  return `Translate each field into the languages it lists.\n\n${JSON.stringify({ fields }, null, 2)}`;
}

export function claudeTranslator(apiKey: string): Translator {
  const client = new Anthropic({ apiKey, timeout: TIMEOUT_MS, maxRetries: 1 });
  return {
    async translate(request: TranslationRequest): Promise<TranslationResult> {
      if (!request.fields.some((f) => f.targets.length)) return { ok: true, data: {} };
      try {
        const response = await client.messages.parse({
          model: MODEL,
          max_tokens: MAX_TOKENS,
          system: SYSTEM_PROMPT,
          messages: [{ role: "user", content: userMessage(request) }],
          output_config: { effort: "low", format: zodOutputFormat(answerSchema(request)) },
        });
        log({ event: "translate_api_done", stopReason: response.stop_reason, inputTokens: response.usage?.input_tokens, outputTokens: response.usage?.output_tokens });
        // A refusal, or an answer cut by max_tokens: nothing trustworthy to fill in.
        if (response.stop_reason === "refusal" || response.stop_reason === "max_tokens" || response.parsed_output == null) {
          log({ event: "translate_no_answer", stopReason: response.stop_reason });
          return { ok: false, error: "translate_failed" };
        }
        return { ok: true, data: response.parsed_output as Record<string, string> };
      } catch (error) {
        log({ event: "translate_api_failed", error });
        return { ok: false, error: "translate_failed" };
      }
    },
  };
}
