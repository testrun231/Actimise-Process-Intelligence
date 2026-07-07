import OpenAI from "openai";
import Anthropic from "@anthropic-ai/sdk";

// ──────────────────────────────────────────────────────────────────────────
// OpenAI client — used when an OpenAI model is selected and for specialist
// OpenAI-only tasks such as transcription.
// ──────────────────────────────────────────────────────────────────────────

const openAiApiKey =
  process.env.AI_INTEGRATIONS_OPENAI_API_KEY?.trim() ||
  process.env.OPENAI_API_KEY?.trim();

const openAiBaseUrl =
  process.env.AI_INTEGRATIONS_OPENAI_BASE_URL ??
  process.env.OPENAI_BASE_URL;

const normalisedOpenAiBaseUrl = openAiBaseUrl?.trim().replace(/\/+$/, "");

if (!openAiApiKey) {
  console.warn(
    "[ai] OpenAI API key not set — OpenAI/Azure OpenAI calls will not work. " +
      "Set AI_INTEGRATIONS_OPENAI_API_KEY or OPENAI_API_KEY.",
  );
}

export const openai = new OpenAI({
  apiKey: openAiApiKey ?? "missing-openai-key",
  ...(normalisedOpenAiBaseUrl ? { baseURL: normalisedOpenAiBaseUrl } : {}),
});

// ──────────────────────────────────────────────────────────────────────────
// Anthropic client — used when an Anthropic model is selected.
// ──────────────────────────────────────────────────────────────────────────

const anthropicApiKey = process.env.ANTHROPIC_API_KEY?.trim();

if (!anthropicApiKey) {
  console.warn(
    "[ai] ANTHROPIC_API_KEY not set — Anthropic calls will not work. " +
      "Set ANTHROPIC_API_KEY before selecting an Anthropic model.",
  );
}

export const anthropic = new Anthropic({
  apiKey: anthropicApiKey ?? "missing-anthropic-key",
});
