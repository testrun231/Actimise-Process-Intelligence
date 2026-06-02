import type Anthropic from "@anthropic-ai/sdk";
import { db, settingsTable } from "@workspace/db";
import { anthropic, openai } from "@workspace/integrations-openai-ai-server";


// Re-export for any callers that need raw clients
export { anthropic, openai };

// ──────────────────────────────────────────────────────────────────────────
// Model selection — primary models for the platform
// ──────────────────────────────────────────────────────────────────────────

const MODEL_PRIMARY = process.env.AI_MODEL_PRIMARY ?? "claude-sonnet-4-5-20250929";
const MODEL_VALIDATOR = process.env.AI_MODEL_VALIDATOR ?? "claude-haiku-4-5-20251001";
const OPENAI_LATEST_MODEL = "gpt-5.5";
const SETTINGS_CACHE_MS = 60_000;

type AiProvider = "anthropic" | "openai";

type ResolvedAiModel = {
  provider: AiProvider;
  model: string;
  source: "override" | "settings" | "environment";
};

let settingsModelCache: { text: string | null; vision: string | null; expiresAt: number } | null = null;

function normaliseModelId(model: string | null | undefined): string | null {
  const trimmed = model?.trim();
  if (!trimmed) return null;
  if (trimmed === "gpt-5.2" || trimmed === "gpt-5.2-mini") return OPENAI_LATEST_MODEL;
  return trimmed;
}

function providerForModel(model: string): AiProvider {
  const lower = model.toLowerCase();
  if (lower.startsWith("gpt-") || lower.startsWith("o1") || lower.startsWith("o3") || lower.startsWith("o4")) {
    return "openai";
  }
  return "anthropic";
}

async function getSettingsModels(): Promise<{ text: string | null; vision: string | null }> {
  const now = Date.now();
  if (settingsModelCache && settingsModelCache.expiresAt > now) {
    return { text: settingsModelCache.text, vision: settingsModelCache.vision };
  }

  try {
    const [settings] = await db
      .select({ aiModelText: settingsTable.aiModelText, aiModelVision: settingsTable.aiModelVision })
      .from(settingsTable)
      .limit(1);
    const value = {
      text: normaliseModelId(settings?.aiModelText),
      vision: normaliseModelId(settings?.aiModelVision),
    };
    settingsModelCache = { ...value, expiresAt: now + SETTINGS_CACHE_MS };
    return value;
  } catch (err) {
    console.warn("[ai] Could not load AI model setting; falling back to AI_MODEL_PRIMARY.", {
      error: err instanceof Error ? err.message : String(err),
    });
    const value = { text: null, vision: null };
    settingsModelCache = { ...value, expiresAt: now + SETTINGS_CACHE_MS };
    return value;
  }
}

async function getSettingsTextModel(): Promise<string | null> {
  return (await getSettingsModels()).text;
}

async function getSettingsVisionModel(): Promise<string | null> {
  return (await getSettingsModels()).vision;
}

async function resolveTextModel(modelOverride?: string): Promise<ResolvedAiModel> {
  const override = normaliseModelId(modelOverride);
  if (override) {
    return { provider: providerForModel(override), model: override, source: "override" };
  }

  const configured = await getSettingsTextModel();
  if (configured) {
    return { provider: providerForModel(configured), model: configured, source: "settings" };
  }

  return { provider: providerForModel(MODEL_PRIMARY), model: MODEL_PRIMARY, source: "environment" };
}

async function resolveVisionModel(modelOverride?: string): Promise<ResolvedAiModel> {
  const override = normaliseModelId(modelOverride);
  if (override) {
    return { provider: providerForModel(override), model: override, source: "override" };
  }

  const configured = await getSettingsVisionModel();
  if (configured) {
    return { provider: providerForModel(configured), model: configured, source: "settings" };
  }

  return resolveTextModel();
}

export async function getConfiguredTextModelId(modelOverride?: string): Promise<string> {
  const resolved = await resolveTextModel(modelOverride);
  return resolved.model;
}

export async function getConfiguredOpenAiTextModelId(): Promise<string> {
  const resolved = await resolveTextModel();
  return resolved.provider === "openai" ? resolved.model : OPENAI_LATEST_MODEL;
}

function extractOpenAiResponsesText(response: any): string {
  if (typeof response?.output_text === "string") return response.output_text;
  const chunks: string[] = [];
  for (const item of response?.output ?? []) {
    for (const content of item?.content ?? []) {
      if (typeof content?.text === "string") chunks.push(content.text);
      if (typeof content?.value === "string") chunks.push(content.value);
    }
  }
  return chunks.join("");
}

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
  const resolved = await resolveTextModel(modelOverride);

  if (resolved.provider === "openai") {
    const response = await (openai as any).responses.create({
      model: resolved.model,
      max_output_tokens: maxTokens,
      input: [
        { role: "system", content: systemPrompt },
        { role: "user", content: userPrompt },
      ],
    });
    return extractOpenAiResponsesText(response);
  }

  const response = await anthropic.messages.create({
    model: resolved.model,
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
  const resolved = lastMessageImages?.length ? await resolveVisionModel() : await resolveTextModel();
  if (resolved.provider === "openai") {
    const lastUser = [...messages].reverse().find((message) => message.role === "user");
    const input = [
      { role: "system", content: systemPrompt },
      ...messages.map((message, index) => {
        const isLastUser = message === lastUser && index === messages.lastIndexOf(lastUser as TextMessage);
        if (isLastUser && lastMessageImages?.length) {
          return {
            role: message.role,
            content: [
              { type: "input_text", text: message.content },
              ...lastMessageImages.slice(0, 4).map((imageUrl) => ({ type: "input_image", image_url: imageUrl })),
            ],
          };
        }
        return { role: message.role, content: message.content };
      }),
    ];
    const response = await (openai as any).responses.create({
      model: resolved.model,
      max_output_tokens: 8192,
      input,
    });
    const text = extractOpenAiResponsesText(response);
    onChunk(text);
    return text;
  }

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
    model: resolved.model,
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
