import type Anthropic from "@anthropic-ai/sdk";
import { db, settingsTable } from "@workspace/db";
import { anthropic, openai } from "@workspace/integrations-openai-ai-server";


// Re-export for any callers that need raw clients
export { anthropic, openai };

// ──────────────────────────────────────────────────────────────────────────
// Model selection — primary models for the platform
// ──────────────────────────────────────────────────────────────────────────

const DEFAULT_TEXT_MODEL = "claude-sonnet-4-5-20250929";
const MODEL_VALIDATOR = process.env.AI_MODEL_VALIDATOR ?? "claude-haiku-4-5-20251001";
const OPENAI_API_KEY_ENV_KEYS = ["AI_INTEGRATIONS_OPENAI_API_KEY", "OPENAI_API_KEY"] as const;
const OPENAI_BASE_URL_ENV_KEYS = ["AI_INTEGRATIONS_OPENAI_BASE_URL", "OPENAI_BASE_URL"] as const;
const OPENAI_MODEL_ENV_KEYS = ["AI_INTEGRATIONS_OPENAI_MODEL", "OPENAI_MODEL"] as const;

function firstEnvValue(keys: readonly string[]): { key: string | null; value: string | null } {
  for (const key of keys) {
    const value = process.env[key]?.trim();
    if (value) return { key, value };
  }
  return { key: null, value: null };
}

const OPENAI_FALLBACK_MODEL =
  firstEnvValue(OPENAI_MODEL_ENV_KEYS).value ||
  "gpt-5.4";
const SETTINGS_CACHE_MS = 60_000;

type AiProvider = "anthropic" | "openai";

type ResolvedAiModel = {
  provider: AiProvider;
  model: string;
  source: "override" | "settings" | "environment";
};

export class AiProviderRequestError extends Error {
  readonly status: number;
  readonly code:
    | "AI_PROVIDER_AUTH_ERROR"
    | "AI_PROVIDER_RATE_LIMIT"
    | "AI_PROVIDER_MODEL_ERROR"
    | "AI_PROVIDER_ERROR";
  readonly provider: AiProvider;
  readonly model: string;
  readonly upstreamStatus: number | null;
  readonly upstreamCode: string | null;
  readonly expose = true;

  constructor(opts: {
    message: string;
    code: AiProviderRequestError["code"];
    status: number;
    provider: AiProvider;
    model: string;
    upstreamStatus?: number | null;
    upstreamCode?: string | null;
  }) {
    super(opts.message);
    this.name = "AiProviderRequestError";
    this.status = opts.status;
    this.code = opts.code;
    this.provider = opts.provider;
    this.model = opts.model;
    this.upstreamStatus = opts.upstreamStatus ?? null;
    this.upstreamCode = opts.upstreamCode ?? null;
  }
}

let settingsModelCache: { text: string | null; vision: string | null; expiresAt: number } | null = null;

function normaliseModelId(model: string | null | undefined): string | null {
  const trimmed = model?.trim();
  if (!trimmed) return null;
  if (trimmed === "gpt-5.2" || trimmed === "gpt-5.2-mini") return OPENAI_FALLBACK_MODEL;
  return trimmed;
}

function firstConfiguredModel(...models: Array<string | null | undefined>): string {
  for (const model of models) {
    const normalised = normaliseModelId(model);
    if (normalised) return normalised;
  }
  return DEFAULT_TEXT_MODEL;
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

  const envModel = firstConfiguredModel(
    process.env.AI_MODEL_PRIMARY,
    process.env.AI_INTEGRATIONS_OPENAI_MODEL,
    process.env.OPENAI_MODEL,
  );
  return { provider: providerForModel(envModel), model: envModel, source: "environment" };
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
  return resolved.provider === "openai" ? resolved.model : OPENAI_FALLBACK_MODEL;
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

function getOpenAiBaseUrlConfigured(): boolean {
  return Boolean(firstEnvValue(OPENAI_BASE_URL_ENV_KEYS).value);
}

function getOpenAiApiKeyConfigured(): boolean {
  return Boolean(firstEnvValue(OPENAI_API_KEY_ENV_KEYS).value);
}

export async function getAiRuntimeDiagnostics(modelOverride?: string) {
  const resolved = await resolveTextModel(modelOverride);
  const primaryModel = firstEnvValue(["AI_MODEL_PRIMARY"]);
  const openAiModel = firstEnvValue(OPENAI_MODEL_ENV_KEYS);
  const openAiKey = firstEnvValue(OPENAI_API_KEY_ENV_KEYS);
  const openAiBaseUrl = firstEnvValue(OPENAI_BASE_URL_ENV_KEYS);
  const anthropicKey = firstEnvValue(["ANTHROPIC_API_KEY"]);
  const missing: string[] = [];

  if (resolved.provider === "openai" && !openAiKey.value) {
    missing.push("AI_INTEGRATIONS_OPENAI_API_KEY or OPENAI_API_KEY");
  }
  if (resolved.provider === "anthropic" && !anthropicKey.value) {
    missing.push("ANTHROPIC_API_KEY");
  }

  return {
    selectedProvider: resolved.provider,
    selectedModel: resolved.model,
    selectedModelSource: resolved.source,
    environmentModel: primaryModel.value ?? null,
    environmentModelSource: primaryModel.key,
    openAiModel: openAiModel.value ?? null,
    openAiModelSource: openAiModel.key,
    openAiApiKeyConfigured: Boolean(openAiKey.value),
    openAiApiKeySource: openAiKey.key,
    openAiBaseUrlConfigured: Boolean(openAiBaseUrl.value),
    openAiBaseUrlSource: openAiBaseUrl.key,
    anthropicApiKeyConfigured: Boolean(anthropicKey.value),
    anthropicApiKeySource: anthropicKey.key,
    validatorModel: MODEL_VALIDATOR,
    missing,
  };
}

function getErrorStatus(error: unknown): number | null {
  const candidate =
    (error as any)?.status ??
    (error as any)?.statusCode ??
    (error as any)?.response?.status;
  const status = Number(candidate);
  return Number.isFinite(status) ? status : null;
}

function getErrorCode(error: unknown): string | null {
  const raw =
    (error as any)?.code ??
    (error as any)?.error?.code ??
    (error as any)?.error?.type ??
    (error as any)?.type;
  return typeof raw === "string" && raw.trim() ? raw.trim() : null;
}

function sanitiseProviderErrorMessage(message: string): string {
  return message
    .replace(/sk-[A-Za-z0-9_-]{8,}/g, "sk-***")
    .replace(/Bearer\s+[A-Za-z0-9._~+/-]+=*/gi, "Bearer ***")
    .replace(/api[-_ ]?key\s*[:=]\s*[^,\s;]+/gi, "api key=***");
}

function classifyAiProviderError(
  error: unknown,
  resolved: ResolvedAiModel,
): AiProviderRequestError {
  const upstreamStatus = getErrorStatus(error);
  const upstreamCode = getErrorCode(error);
  const message = sanitiseProviderErrorMessage(error instanceof Error ? error.message : String(error));
  const signature = `${upstreamCode ?? ""} ${message}`.toLowerCase();

  let code: AiProviderRequestError["code"] = "AI_PROVIDER_ERROR";
  let status = 502;
  let publicMessage = "AI provider request failed. Check AI provider configuration and try again.";

  if (
    upstreamStatus === 401 ||
    upstreamStatus === 403 ||
    /auth|unauthori[sz]ed|forbidden|api[_ -]?key|invalid[_ -]?key|permission/.test(signature)
  ) {
    code = "AI_PROVIDER_AUTH_ERROR";
    status = 502;
    publicMessage = "AI provider authentication failed. Check AI provider key/base URL/model deployment.";
  } else if (upstreamStatus === 429 || /rate[_ -]?limit|quota|too many requests/.test(signature)) {
    code = "AI_PROVIDER_RATE_LIMIT";
    status = 503;
    publicMessage = "AI provider rate limit reached. Please retry shortly or check provider quota.";
  } else if (
    upstreamStatus === 400 ||
    upstreamStatus === 404 ||
    /model|deployment|not found|unsupported|invalid_request/.test(signature)
  ) {
    code = "AI_PROVIDER_MODEL_ERROR";
    status = 502;
    publicMessage = "AI provider model/deployment failed. Check the configured model or Azure deployment name.";
  }

  console.error("[ai] Provider request failed", {
    provider: resolved.provider,
    model: resolved.model,
    modelSource: resolved.source,
    upstreamStatus,
    upstreamCode,
    mappedStatus: status,
    mappedCode: code,
    openAiBaseUrlConfigured: resolved.provider === "openai" ? getOpenAiBaseUrlConfigured() : undefined,
    message,
  });

  return new AiProviderRequestError({
    message: publicMessage,
    code,
    status,
    provider: resolved.provider,
    model: resolved.model,
    upstreamStatus,
    upstreamCode,
  });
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
    try {
      const response = await (openai as any).responses.create({
        model: resolved.model,
        max_output_tokens: maxTokens,
        input: [
          { role: "system", content: systemPrompt },
          { role: "user", content: userPrompt },
        ],
      });
      return extractOpenAiResponsesText(response);
    } catch (error) {
      throw classifyAiProviderError(error, resolved);
    }
  }

  let response: Awaited<ReturnType<typeof anthropic.messages.create>>;
  try {
    response = await anthropic.messages.create({
      model: resolved.model,
      max_tokens: maxTokens,
      system: systemPrompt,
      messages: [{ role: "user", content: userPrompt }],
    });
  } catch (error) {
    throw classifyAiProviderError(error, resolved);
  }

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
    try {
      const response = await (openai as any).responses.create({
        model: resolved.model,
        max_output_tokens: 8192,
        input,
      });
      const text = extractOpenAiResponsesText(response);
      onChunk(text);
      return text;
    } catch (error) {
      throw classifyAiProviderError(error, resolved);
    }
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

  try {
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
  } catch (error) {
    throw classifyAiProviderError(error, resolved);
  }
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
