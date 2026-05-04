import type Anthropic from "@anthropic-ai/sdk";
import { anthropic, openai } from "@workspace/integrations-openai-ai-server";


// Re-export for any callers that need raw clients
export { anthropic, openai };

// ──────────────────────────────────────────────────────────────────────────
// Model selection — primary models for the platform
// ──────────────────────────────────────────────────────────────────────────

const MODEL_PRIMARY = process.env.AI_MODEL_PRIMARY ?? "claude-sonnet-4-5-20250929";
const MODEL_VALIDATOR = process.env.AI_MODEL_VALIDATOR ?? "claude-haiku-4-5-20251001";

// ──────────────────────────────────────────────────────────────────────────
// JSON parsing helpers — unchanged from previous version
// ──────────────────────────────────────────────────────────────────────────

export function stripCodeFences(raw: string): string {
  return raw
    .trim()
    .replace(/^```(?:json|JSON|js|typescript|ts)?\s*/m, "")
    .replace(/\s*```\s*$/m, "")
    .trim();
}

export function extractJsonObject(raw: string): string | null {
  const cleaned = stripCodeFences(raw);
  const m = cleaned.match(/\{[\s\S]*\}/);
  return m ? m[0] : null;
}

export function extractJsonArray(raw: string): string | null {
  const cleaned = stripCodeFences(raw);
  const m = cleaned.match(/^\s*\[[\s\S]*\]/) ?? cleaned.match(/\[[\s\S]*\]/);
  return m ? m[0] : null;
}

// ──────────────────────────────────────────────────────────────────────────
// Message types
// ──────────────────────────────────────────────────────────────────────────

type TextMessage = { role: "user" | "assistant"; content: string };

type AnthropicTextBlock = { type: "text"; text: string };
type AnthropicImageBlock = {
  type: "image";
  source: {
    type: "base64";
    media_type: "image/jpeg" | "image/png" | "image/gif" | "image/webp";
    data: string;
  };
};
type AnthropicContentBlock = AnthropicTextBlock | AnthropicImageBlock;

// ──────────────────────────────────────────────────────────────────────────
// generateText — single-shot completion, returns the full text
// ──────────────────────────────────────────────────────────────────────────

export async function generateText(
  systemPrompt: string,
  userPrompt: string,
  maxTokens = 8192,
  modelOverride?: string,
): Promise<string> {
  const response = await anthropic.messages.create({
    model: modelOverride ?? MODEL_PRIMARY,
    max_tokens: maxTokens,
    system: systemPrompt,
    messages: [{ role: "user", content: userPrompt }],
  });

  // Anthropic returns content as an array of blocks; we want concatenated text
  const text = response.content
     .filter((block): block is Anthropic.TextBlock => block.type === "text")
    .map((block) => block.text)
    .join("");

  return text;
}

// ──────────────────────────────────────────────────────────────────────────
// streamText — streaming chat with optional vision
// ──────────────────────────────────────────────────────────────────────────

export async function streamText(
  systemPrompt: string,
  messages: TextMessage[],
  onChunk: (chunk: string) => void,
  lastMessageImages?: string[],
): Promise<string> {
  // Convert plain text messages to Anthropic's format, attaching images to
  // the last user message if any are provided
  const formattedMessages = messages.map((m, idx) => {
    const isLast = idx === messages.length - 1;
    if (isLast && m.role === "user" && lastMessageImages && lastMessageImages.length > 0) {
      const blocks: AnthropicContentBlock[] = [
        { type: "text", text: m.content },
        ...lastMessageImages.slice(0, 4).map((dataUrl): AnthropicImageBlock => {
          const { mediaType, base64 } = parseDataUrl(dataUrl);
          return {
            type: "image",
            source: {
              type: "base64",
              media_type: mediaType,
              data: base64,
            },
          };
        }),
      ];
      return { role: "user" as const, content: blocks };
    }
    return { role: m.role, content: m.content };
  });

  const stream = await anthropic.messages.stream({
    model: MODEL_PRIMARY,
    max_tokens: 8192,
    system: systemPrompt,
    messages: formattedMessages,
  });

  let fullResponse = "";
  for await (const event of stream) {
    if (event.type === "content_block_delta" && event.delta.type === "text_delta") {
      const chunk = event.delta.text;
      fullResponse += chunk;
      onChunk(chunk);
    }
  }

  return fullResponse;
}

// ──────────────────────────────────────────────────────────────────────────
// Helpers
// ──────────────────────────────────────────────────────────────────────────

function parseDataUrl(dataUrl: string): {
  mediaType: "image/jpeg" | "image/png" | "image/gif" | "image/webp";
  base64: string;
} {
  // dataUrl format: data:image/png;base64,iVBORw0KGgo...
  const match = dataUrl.match(/^data:(image\/(?:jpeg|png|gif|webp));base64,(.+)$/);
  if (!match) {
    throw new Error(
      "Invalid image data URL. Expected format: data:image/<type>;base64,<data>",
    );
  }
  return {
    mediaType: match[1] as "image/jpeg" | "image/png" | "image/gif" | "image/webp",
    base64: match[2],
  };
}