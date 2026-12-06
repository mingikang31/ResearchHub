import type { AIModelOption, AIProvider } from "../types";

export const AI_PROVIDER_OPTIONS: Array<{
  id: AIProvider;
  label: string;
  defaultModel: string;
  keyPlaceholder: string;
  keyUrl: string;
}> = [
  {
    id: "anthropic",
    label: "Anthropic Claude",
    defaultModel: "claude-opus-5-5",
    keyPlaceholder: "Anthropic API key",
    keyUrl: "https://platform.claude.com/settings/keys"
  },
  {
    id: "openai",
    label: "OpenAI ChatGPT",
    defaultModel: "gpt-6.2-sol",
    keyPlaceholder: "OpenAI API key",
    keyUrl: "https://platform.openai.com/api-keys"
  },
  {
    id: "gemini",
    label: "Google Gemini",
    defaultModel: "gemini-4-neon",
    keyPlaceholder: "Google AI Studio API key",
    keyUrl: "https://aistudio.google.com/apikey"
  }
];

/**
 * Built-in lists, newest and most capable first (checked against each provider's docs
 * on 2026-12-05). "Refresh models" in Settings replaces these with the live list for
 * your key, so new releases show up without an app update.
 */
export const AI_MODEL_PRESETS: Record<AIProvider, AIModelOption[]> = {
  anthropic: [
    { id: "claude-opus-5-5", label: "Claude Opus 5.5" },
    { id: "claude-sonnet-5-5", label: "Claude Sonnet 5.5" },
    { id: "claude-haiku-5-5", label: "Claude Haiku 5.5" },
    { id: "claude-fable-5-2", label: "Claude Fable 5.2" },
    { id: "claude-opus-5", label: "Claude Opus 5" },
    { id: "claude-sonnet-5", label: "Claude Sonnet 5" },
    { id: "claude-opus-4-8", label: "Claude Opus 4.8" },
    { id: "claude-haiku-4-5", label: "Claude Haiku 4.5" }
  ],
  openai: [
    { id: "gpt-6.2-astra", label: "GPT-6.2 Astra" },
    { id: "gpt-6.2-sol", label: "GPT-6.2 Sol" },
    { id: "gpt-6.1-terra", label: "GPT-6.1 Terra" },
    { id: "gpt-6-luna", label: "GPT-6 Luna" },
    { id: "gpt-5.6-sol", label: "GPT-5.6 Sol" },
    { id: "gpt-5.5", label: "GPT-5.5" }
  ],
  gemini: [
    { id: "gemini-4-carbon", label: "Gemini 4 Carbon" },
    { id: "gemini-4-neon", label: "Gemini 4 Neon" },
    { id: "gemini-4-hydrogen", label: "Gemini 4 Hydrogen" },
    { id: "gemini-3.8-flash", label: "Gemini 3.8 Flash" },
    { id: "gemini-3.5-flash-lite", label: "Gemini 3.5 Flash-Lite" }
  ]
};

/** Models the app used to offer that are retired or long superseded: move them to the default. */
const RETIRED_MODELS: Record<AIProvider, RegExp> = {
  anthropic: /^claude-(3|instant|2|sonnet-4-2025|opus-4-2025|opus-4-1)/,
  openai: /^(gpt-4|gpt-3|gpt-5\.4|gpt-5-|gpt-5$)/,
  gemini: /^gemini-(1|2)\./
};

export type AISettingsState = {
  provider: AIProvider;
  models: Record<AIProvider, string>;
  keys: Record<AIProvider, string>;
};

const STORAGE_KEY = "rh-ai-settings-v1";
const MODEL_CACHE_KEY = "rh-ai-model-lists-v1";

export function getProviderLabel(provider: AIProvider): string {
  return AI_PROVIDER_OPTIONS.find((option) => option.id === provider)?.label ?? provider;
}

export function getDefaultModel(provider: AIProvider): string {
  return AI_PROVIDER_OPTIONS.find((option) => option.id === provider)?.defaultModel ?? "claude-opus-5-5";
}

function normalizeStoredModel(provider: AIProvider, model: string | undefined): string {
  const trimmed = model?.trim() ?? "";
  if (!trimmed || RETIRED_MODELS[provider].test(trimmed)) return getDefaultModel(provider);
  return trimmed;
}

export function getSelectedModel(settings: AISettingsState): string {
  return normalizeStoredModel(settings.provider, settings.models[settings.provider]);
}

/* ── Live model lists (fetched with the user's key, cached on this Mac) ── */

type ModelCache = Partial<Record<AIProvider, { fetchedAt: string; models: AIModelOption[] }>>;

function readModelCache(): ModelCache {
  try {
    return JSON.parse(localStorage.getItem(MODEL_CACHE_KEY) || "{}") as ModelCache;
  } catch {
    return {};
  }
}

export function getCachedModelList(provider: AIProvider): { fetchedAt: string; models: AIModelOption[] } | null {
  const entry = readModelCache()[provider];
  return entry && Array.isArray(entry.models) && entry.models.length ? entry : null;
}

export function saveModelList(provider: AIProvider, models: AIModelOption[]): void {
  try {
    const cache = readModelCache();
    cache[provider] = { fetchedAt: new Date().toISOString(), models };
    localStorage.setItem(MODEL_CACHE_KEY, JSON.stringify(cache));
  } catch {
    // Storage can be unavailable; the list then lasts for the session only.
  }
}

/** The models to offer: the live list when we have one, else the built-in list. */
export function getModelOptions(provider: AIProvider): AIModelOption[] {
  return getCachedModelList(provider)?.models ?? AI_MODEL_PRESETS[provider];
}

export function isPresetModel(provider: AIProvider, model: string): boolean {
  return getModelOptions(provider).some((entry) => entry.id === model);
}

export function getModelLabel(provider: AIProvider, model: string): string {
  return (
    getModelOptions(provider).find((entry) => entry.id === model)?.label ??
    AI_MODEL_PRESETS[provider].find((entry) => entry.id === model)?.label ??
    model
  );
}

function emptyKeys(): Record<AIProvider, string> {
  return { anthropic: "", openai: "", gemini: "" };
}

function defaultModels(): Record<AIProvider, string> {
  return {
    anthropic: getDefaultModel("anthropic"),
    openai: getDefaultModel("openai"),
    gemini: getDefaultModel("gemini")
  };
}

export function loadAISettings(): AISettingsState {
  const fallback: AISettingsState = { provider: "anthropic", models: defaultModels(), keys: emptyKeys() };

  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) {
      const legacyKey = localStorage.getItem("rh-ai-key") || "";
      return legacyKey ? { ...fallback, provider: "openai", keys: { ...fallback.keys, openai: legacyKey } } : fallback;
    }

    const parsed = JSON.parse(raw) as Partial<AISettingsState> & { model?: string; keys?: Record<string, string> };
    // Providers that were removed (xAI, DeepSeek) fall back to Claude; their keys stay stored
    // untouched so they come back if those providers return.
    const provider = AI_PROVIDER_OPTIONS.find((option) => option.id === parsed.provider)?.id ?? fallback.provider;
    const stored: Partial<Record<AIProvider, string>> = parsed.models ?? {};
    const models = Object.fromEntries(
      AI_PROVIDER_OPTIONS.map(({ id }) => [
        id,
        normalizeStoredModel(id, stored[id] ?? (provider === id ? parsed.model : undefined))
      ])
    ) as Record<AIProvider, string>;

    return { provider, models, keys: { ...fallback.keys, ...(parsed.keys ?? {}) } };
  } catch {
    return fallback;
  }
}

export function saveAISettings(settings: AISettingsState): void {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(settings));
  } catch {
    // Storage can be unavailable; settings then last for the session only.
  }
}

/** Quick prompts used by the assistant and the reader's selection toolbar. */
export const QUICK_PROMPTS: Array<{ label: string; prompt: string; multi?: boolean }> = [
  { label: "Summarize", prompt: "Summarize the key findings in a short paragraph." },
  { label: "Key contributions", prompt: "List the main contributions as concise bullet points." },
  { label: "Methods", prompt: "Explain the methodology in plain language, step by step." },
  { label: "Limitations", prompt: "What are the limitations of this work, stated and unstated?" },
  { label: "Compare", prompt: "Compare the selected papers and explain their main differences in methodology, evidence, and conclusions.", multi: true },
  { label: "Agree vs disagree", prompt: "Where do the selected papers agree and disagree? Highlight the strongest evidence on each side.", multi: true },
  { label: "Lit review", prompt: "Draft a short literature review that synthesizes the selected papers into one coherent narrative.", multi: true }
];

export function selectionPrompt(kind: "explain" | "define" | "why", text: string): string {
  const quoted = `"${text.trim().slice(0, 1500)}"`;
  if (kind === "define") {
    return `Define the key term or concept in this passage, in the context of this paper:\n\n${quoted}`;
  }
  if (kind === "why") {
    return `Why does this matter for the paper's argument? Explain its role:\n\n${quoted}`;
  }
  return `Explain this passage from the paper in plain language:\n\n${quoted}`;
}
