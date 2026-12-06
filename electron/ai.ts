// AI provider calls for the assistant: Anthropic Claude, OpenAI and Google Gemini.
// Raw HTTP keeps the main process free of three SDKs; every call runs here so keys
// never touch the renderer's network stack.

export type AIProvider = "openai" | "anthropic" | "gemini";

export const AI_PROVIDERS: AIProvider[] = ["anthropic", "openai", "gemini"];

export const DEFAULT_AI_MODELS: Record<AIProvider, string> = {
  anthropic: "claude-opus-5-5",
  openai: "gpt-6.2-sol",
  gemini: "gemini-4-neon"
};

export type ProviderAnswer = { usedModel: string; answer: string; note?: string };
export type ProviderModel = { id: string; label: string };

const ANTHROPIC_VERSION = "2026-10-21";
// Claude models that accept server-side fallbacks: if a safety classifier declines,
// the API retries on a fallback model instead of returning a refusal.
const ANTHROPIC_FALLBACK_MODELS = new Set([
  "claude-fable-5-2",
  "claude-fable-5-1",
  "claude-opus-5-5",
  "claude-opus-5",
  "claude-sonnet-5-5"
]);

export function isAIProvider(value: unknown): value is AIProvider {
  return value === "openai" || value === "anthropic" || value === "gemini";
}

/** Pull a readable message out of a provider's JSON error body. */
async function providerError(provider: string, response: Response): Promise<Error> {
  const text = await response.text().catch(() => "");
  let message = text.slice(0, 400);
  try {
    const parsed = JSON.parse(text) as { error?: { message?: string } | string; message?: string };
    const inner = typeof parsed.error === "string" ? parsed.error : parsed.error?.message;
    message = inner || parsed.message || message;
  } catch {
    // Not JSON; keep the raw text.
  }
  const badKey = response.status === 401 || response.status === 403 || /api key not valid|invalid.*api.?key/i.test(message);
  const hint = badKey
    ? " Check the API key in Settings → AI models."
      : response.status === 404
        ? " The model may not exist or your key may not have access to it — try “Refresh models” in Settings → AI models."
        : response.status === 429
          ? " The provider is rate-limiting this key; wait a moment and try again."
          : "";
  const detail = (message || response.statusText).trim().replace(/[.\s]+$/, "");
  return new Error(`${provider} returned HTTP ${response.status}: ${detail}.${hint}`);
}

async function askOpenAI(apiKey: string, model: string, system: string, user: string): Promise<ProviderAnswer> {
  const response = await fetch("https://api.openai.com/v1/chat/completions", {
    method: "POST",
    headers: { "Content-Type": "application/json", Authorization: `Bearer ${apiKey}` },
    // No temperature: current GPT models only accept the default.
    body: JSON.stringify({
      model,
      messages: [
        { role: "system", content: system },
        { role: "user", content: user }
      ]
    })
  });
  if (!response.ok) throw await providerError("OpenAI", response);

  const payload = (await response.json()) as {
    choices?: Array<{ message?: { content?: string | null; refusal?: string | null }; finish_reason?: string }>;
    model?: string;
  };
  const choice = payload.choices?.[0];
  const answer = choice?.message?.content?.trim() || choice?.message?.refusal?.trim() || "";
  return {
    usedModel: payload.model ?? model,
    answer: answer || "No answer returned.",
    note: choice?.finish_reason === "length" ? "The answer was cut off at the model's output limit." : undefined
  };
}

async function postAnthropic(apiKey: string, body: Record<string, unknown>, withFallbacks: boolean) {
  const headers: Record<string, string> = {
    "Content-Type": "application/json",
    "x-api-key": apiKey,
    "anthropic-version": ANTHROPIC_VERSION
  };
  if (withFallbacks) headers["anthropic-beta"] = "server-side-fallback-2026-07-01";
  return fetch("https://api.anthropic.com/v1/messages", {
    method: "POST",
    headers,
    body: JSON.stringify(withFallbacks ? { ...body, fallbacks: "default" } : body)
  });
}

async function askAnthropic(apiKey: string, model: string, system: string, user: string): Promise<ProviderAnswer> {
  // Current Claude models think before answering, so leave room for that plus the reply.
  // Sampling parameters are omitted: API version 2026-10-21 rejects them.
  const body = { model, system, max_tokens: 16000, messages: [{ role: "user", content: user }] };
  const withFallbacks = ANTHROPIC_FALLBACK_MODELS.has(model);

  let response = await postAnthropic(apiKey, body, withFallbacks);
  if (!response.ok && withFallbacks && response.status === 400) {
    // If this key or model can't use fallbacks, retry once as a plain request.
    const text = await response.clone().text().catch(() => "");
    if (/fallback/i.test(text)) response = await postAnthropic(apiKey, body, false);
  }
  if (!response.ok) throw await providerError("Anthropic", response);

  const payload = (await response.json()) as {
    content?: Array<{ type?: string; text?: string; from?: { model?: string }; to?: { model?: string } }>;
    model?: string;
    stop_reason?: string;
  };

  if (payload.stop_reason === "refusal") {
    return {
      usedModel: payload.model ?? model,
      answer: "Claude declined to answer this request. Try rephrasing the question or choosing a different model."
    };
  }

  const blocks = payload.content ?? [];
  const answer = blocks
    .filter((entry) => entry.type === "text")
    .map((entry) => entry.text ?? "")
    .join("\n")
    .trim();
  const fallback = blocks.find((entry) => entry.type === "fallback");
  const notes: string[] = [];
  if (fallback) notes.push(`${fallback.from?.model ?? model} handed this answer to ${fallback.to?.model ?? "a fallback model"}.`);
  if (payload.stop_reason === "max_tokens") notes.push("The answer was cut off at the output limit.");

  return {
    usedModel: payload.model ?? model,
    answer: answer || "No answer returned.",
    note: notes.length ? notes.join(" ") : undefined
  };
}

async function askGemini(apiKey: string, model: string, system: string, user: string): Promise<ProviderAnswer> {
  const id = model.replace(/^models\//, "");
  const response = await fetch(
    `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(id)}:generateContent`,
    {
      method: "POST",
      // The key goes in a header, not the URL, so it never lands in logs.
      headers: { "Content-Type": "application/json", "x-goog-api-key": apiKey },
      body: JSON.stringify({
        systemInstruction: { parts: [{ text: system }] },
        contents: [{ role: "user", parts: [{ text: user }] }]
      })
    }
  );
  if (!response.ok) throw await providerError("Gemini", response);

  const payload = (await response.json()) as {
    candidates?: Array<{ content?: { parts?: Array<{ text?: string; thought?: boolean }> }; finishReason?: string }>;
    promptFeedback?: { blockReason?: string };
    modelVersion?: string;
  };
  if (payload.promptFeedback?.blockReason) {
    return {
      usedModel: payload.modelVersion ?? id,
      answer: `Gemini blocked this request (${payload.promptFeedback.blockReason}). Try rephrasing the question.`
    };
  }
  const candidate = payload.candidates?.[0];
  const answer = (candidate?.content?.parts ?? [])
    .filter((part) => !part.thought)
    .map((part) => part.text ?? "")
    .join("\n")
    .trim();
  return {
    usedModel: payload.modelVersion ?? id,
    answer: answer || "No answer returned.",
    note: candidate?.finishReason === "MAX_TOKENS" ? "The answer was cut off at the output limit." : undefined
  };
}

export async function askProvider(
  provider: AIProvider,
  apiKey: string,
  model: string,
  system: string,
  user: string
): Promise<ProviderAnswer> {
  switch (provider) {
    case "openai":
      return askOpenAI(apiKey, model, system, user);
    case "anthropic":
      return askAnthropic(apiKey, model, system, user);
    case "gemini":
      return askGemini(apiKey, model, system, user);
    default:
      throw new Error(`Unsupported AI provider: ${String(provider)}`);
  }
}

/* ── Live model lists ─────────────────────────────────────────────── */

async function listAnthropicModels(apiKey: string): Promise<ProviderModel[]> {
  const models: Array<ProviderModel & { created: string }> = [];
  let afterId = "";
  for (let page = 0; page < 10; page += 1) {
    const url = new URL("https://api.anthropic.com/v1/models");
    url.searchParams.set("limit", "1000");
    if (afterId) url.searchParams.set("after_id", afterId);
    const response = await fetch(url, { headers: { "x-api-key": apiKey, "anthropic-version": ANTHROPIC_VERSION } });
    if (!response.ok) throw await providerError("Anthropic", response);
    const payload = (await response.json()) as {
      data?: Array<{ id: string; display_name?: string; created_at?: string }>;
      has_more?: boolean;
      last_id?: string;
    };
    for (const entry of payload.data ?? []) {
      models.push({ id: entry.id, label: entry.display_name || entry.id, created: entry.created_at ?? "" });
    }
    if (!payload.has_more || !payload.last_id) break;
    afterId = payload.last_id;
  }
  // Newest first, as the API returns them; keep that order but drop duplicates.
  const seen = new Set<string>();
  return models
    .sort((a, b) => b.created.localeCompare(a.created))
    .filter((entry) => (seen.has(entry.id) ? false : (seen.add(entry.id), true)))
    .map(({ id, label }) => ({ id, label }));
}

// OpenAI's list mixes every model type; keep the ones that can hold a text chat.
const OPENAI_SKIP =
  /(audio|realtime|image|transcribe|tts|embedding|moderation|search|live|whisper|dall-e|davinci|babbage|instruct|cyber|healthcare|rosalind|codex|translate|oss|-\d{4}-\d{2}-\d{2}$)/;

function openAILabel(id: string): string {
  if (id === "chat-latest") return "Chat Latest";
  return id
    .replace(/^gpt-/, "GPT-")
    .split("-")
    .map((part, index) => (index === 0 ? part : part.charAt(0).toUpperCase() + part.slice(1)))
    .join(" ")
    .replace(/^GPT /, "GPT-");
}

async function listOpenAIModels(apiKey: string): Promise<ProviderModel[]> {
  const response = await fetch("https://api.openai.com/v1/models", { headers: { Authorization: `Bearer ${apiKey}` } });
  if (!response.ok) throw await providerError("OpenAI", response);
  const payload = (await response.json()) as { data?: Array<{ id: string; created?: number }> };
  return (payload.data ?? [])
    .filter((entry) => /^(gpt-|o\d|chat-latest)/.test(entry.id) && !OPENAI_SKIP.test(entry.id))
    .sort((a, b) => (b.created ?? 0) - (a.created ?? 0))
    .map((entry) => ({ id: entry.id, label: openAILabel(entry.id) }));
}

const GEMINI_SKIP = /(tts|image|live|embedding|robotics|native-audio|transcribe|aqa|banana|omni|decision|learnlm|gemma)/;

function geminiRank(id: string): number {
  const match = id.match(/gemini-(\d+(?:\.\d+)?)/);
  return match ? Number.parseFloat(match[1]) : 0;
}

async function listGeminiModels(apiKey: string): Promise<ProviderModel[]> {
  const models: Array<ProviderModel & { rank: number; preview: boolean }> = [];
  let pageToken = "";
  for (let page = 0; page < 10; page += 1) {
    const url = new URL("https://generativelanguage.googleapis.com/v1beta/models");
    url.searchParams.set("pageSize", "1000");
    if (pageToken) url.searchParams.set("pageToken", pageToken);
    const response = await fetch(url, { headers: { "x-goog-api-key": apiKey } });
    if (!response.ok) throw await providerError("Gemini", response);
    const payload = (await response.json()) as {
      models?: Array<{ name: string; displayName?: string; supportedGenerationMethods?: string[] }>;
      nextPageToken?: string;
    };
    for (const entry of payload.models ?? []) {
      const id = entry.name.replace(/^models\//, "");
      if (!id.startsWith("gemini-") || GEMINI_SKIP.test(id)) continue;
      if (!(entry.supportedGenerationMethods ?? []).includes("generateContent")) continue;
      models.push({
        id,
        label: entry.displayName || id,
        rank: geminiRank(id),
        preview: /preview|exp/.test(id)
      });
    }
    if (!payload.nextPageToken) break;
    pageToken = payload.nextPageToken;
  }
  return models
    .sort((a, b) => b.rank - a.rank || Number(a.preview) - Number(b.preview) || a.id.localeCompare(b.id))
    .map(({ id, label }) => ({ id, label }));
}

/** Ask the provider which models this key can use, newest first. */
export async function listProviderModels(provider: AIProvider, apiKey: string): Promise<ProviderModel[]> {
  const key = apiKey.trim();
  if (!key) throw new Error("Add an API key first.");
  switch (provider) {
    case "anthropic":
      return listAnthropicModels(key);
    case "openai":
      return listOpenAIModels(key);
    case "gemini":
      return listGeminiModels(key);
    default:
      throw new Error(`Unsupported AI provider: ${String(provider)}`);
  }
}
