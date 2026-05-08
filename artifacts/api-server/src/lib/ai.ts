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


export type SafeParseModelJsonResult<T> =
  | { ok: true; value: T; cleaned: string }
  | { ok: false; error: string; cleaned: string; preview: string };

function stripModelJsonFences(raw: string): string {
  return (raw ?? "")
    .trim()
    .replace(/^```(?:json|JSON|ts|typescript|javascript|js)?\s*/i, "")
    .replace(/\s*```\s*$/i, "")
    .trim();
}

function extractBalancedJson(raw: string, expectedRoot: "object" | "array"): string | null {
  const cleaned = stripModelJsonFences(raw);
  const openers = expectedRoot === "array" ? ["[", "{"] : ["{", "["];

  for (const opener of openers) {
    for (let start = cleaned.indexOf(opener); start >= 0; start = cleaned.indexOf(opener, start + 1)) {
      const expectedClose = opener === "{" ? "}" : "]";
      const stack: string[] = [expectedClose];
      let inString = false;
      let escaped = false;

      for (let i = start + 1; i < cleaned.length; i += 1) {
        const ch = cleaned[i];
        if (escaped) { escaped = false; continue; }
        if (ch === "\\") { escaped = true; continue; }
        if (ch === '"') { inString = !inString; continue; }
        if (inString) continue;

        if (ch === "{" || ch === "[") {
          stack.push(ch === "{" ? "}" : "]");
          continue;
        }
        if (ch === stack[stack.length - 1]) {
          stack.pop();
          if (stack.length === 0) return cleaned.slice(start, i + 1).trim();
        }
      }
    }
  }

  return null;
}

export function safeParseModelJson<T>(
  raw: string,
  options?: { expectedRoot?: "object" | "array"; contextLabel?: string },
): SafeParseModelJsonResult<T> {
  const expectedRoot = options?.expectedRoot ?? "object";
  const context = options?.contextLabel ? `${options.contextLabel}: ` : "";
  const fenced = stripModelJsonFences(raw);
  const extracted = extractBalancedJson(fenced, expectedRoot);
  const candidates = [extracted, fenced].filter((v, idx, arr): v is string => Boolean(v) && arr.indexOf(v) === idx);
  let lastError = `${context}No JSON ${expectedRoot} found in model output`;
  let cleaned = extracted ?? fenced;

  for (const candidate of candidates) {
    cleaned = candidate;
    try {
      const parsed = JSON.parse(candidate) as T;
      if (expectedRoot === "object" && (parsed == null || Array.isArray(parsed) || typeof parsed !== "object")) {
        lastError = `${context}Expected JSON object root`;
        continue;
      }
      if (expectedRoot === "array" && !Array.isArray(parsed)) {
        lastError = `${context}Expected JSON array root`;
        continue;
      }
      return { ok: true, value: parsed, cleaned: candidate };
    } catch (err) {
      lastError = `${context}${err instanceof Error ? err.message : String(err)}`;
    }
  }

  return {
    ok: false,
    error: lastError,
    cleaned,
    preview: (raw ?? "").slice(0, 1000),
  };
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