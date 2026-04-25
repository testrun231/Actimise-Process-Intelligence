import OpenAI from "openai";
import Anthropic from "@anthropic-ai/sdk";

// ──────────────────────────────────────────────────────────────────────────
// OpenAI client — used only for audio transcription (Whisper).
// All other AI work goes through the Anthropic client below.
// ──────────────────────────────────────────────────────────────────────────

if (!process.env.OPENAI_API_KEY) {
  console.warn(
    "[ai] OPENAI_API_KEY not set — audio transcription will not work. " +
      "Set OPENAI_API_KEY to enable Whisper transcription.",
  );
}

export const openai = new OpenAI({
  apiKey: process.env.OPENAI_API_KEY ?? "missing-openai-key",
});

// ──────────────────────────────────────────────────────────────────────────
// Anthropic client — used for all extraction, validation, and chat.
// ──────────────────────────────────────────────────────────────────────────

if (!process.env.ANTHROPIC_API_KEY) {
  throw new Error(
    "ANTHROPIC_API_KEY must be set. Generate a key at console.anthropic.com.",
  );
}

export const anthropic = new Anthropic({
  apiKey: process.env.ANTHROPIC_API_KEY,
});