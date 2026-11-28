import type { AIProvider } from "../types";

export const AI_PROVIDER_OPTIONS: Array<{
  id: AIProvider;
  label: string;
  defaultModel: string;
  keyPlaceholder: string;
}> = [
  { id: "openai", label: "OpenAI ChatGPT", defaultModel: "gpt-5.4-mini", keyPlaceholder: "OpenAI API key" },
  { id: "anthropic", label: "Anthropic Claude", defaultModel: "claude-sonnet-4-20250514", keyPlaceholder: "Anthropic API key" },
  { id: "gemini", label: "Google Gemini", defaultModel: "gemini-2.5-flash", keyPlaceholder: "Google AI Studio API key" },
  { id: "xai", label: "xAI Grok", defaultModel: "grok-4", keyPlaceholder: "xAI API key" },
  { id: "deepseek", label: "DeepSeek", defaultModel: "deepseek-chat", keyPlaceholder: "DeepSeek API key" }
];

export const AI_MODEL_PRESETS: Record<AIProvider, Array<{ id: string; label: string }>> = {
  openai: [
    { id: "gpt-5.4", label: "GPT-5.4" },
    { id: "gpt-5.4-mini", label: "GPT-5.4 mini" },
    { id: "gpt-5.4-nano", label: "GPT-5.4 nano" },
    { id: "gpt-4.1", label: "GPT-4.1" },
    { id: "gpt-4.1-mini", label: "GPT-4.1 mini" },
    { id: "gpt-4o", label: "GPT-4o" },
    { id: "gpt-4o-mini", label: "GPT-4o mini" }
  ],
  anthropic: [
    { id: "claude-sonnet-4-20250514", label: "Claude Sonnet 4" },
    { id: "claude-opus-4-20250514", label: "Claude Opus 4" },
    { id: "claude-3-7-sonnet-latest", label: "Claude Sonnet 3.7" },
    { id: "claude-3-5-sonnet-latest", label: "Claude Sonnet 3.5" },
    { id: "claude-3-5-haiku-latest", label: "Claude Haiku 3.5" }
  ],
  gemini: [
    { id: "gemini-2.5-flash", label: "Gemini 2.5 Flash" },
    { id: "gemini-2.5-pro", label: "Gemini 2.5 Pro" },
    { id: "gemini-2.5-flash-lite", label: "Gemini 2.5 Flash-Lite" },
    { id: "gemini-2.0-flash", label: "Gemini 2.0 Flash" }
  ],
  xai: [
    { id: "grok-4", label: "Grok 4" },
    { id: "grok-4-latest", label: "Grok 4 Latest" },
    { id: "grok-3", label: "Grok 3" },
    { id: "grok-3-mini", label: "Grok 3 Mini" }
  ],
  deepseek: [
    { id: "deepseek-chat", label: "DeepSeek Chat" },
    { id: "deepseek-reasoner", label: "DeepSeek Reasoner" }
  ]
};

const AI_MODEL_MIGRATIONS: Partial<Record<AIProvider, Record<string, string>>> = {
  gemini: { "gemini-2.0-flash": "gemini-2.5-flash" },
  xai: { "grok-2-latest": "grok-4" }
};

export type AISettingsState = {
  provider: AIProvider;
  models: Record<AIProvider, string>;
  keys: Record<AIProvider, string>;
};

const STORAGE_KEY = "rh-ai-settings-v1";

export function getProviderLabel(provider: AIProvider): string {
  return AI_PROVIDER_OPTIONS.find((option) => option.id === provider)?.label ?? provider;
}

export function getDefaultModel(provider: AIProvider): string {
  return AI_PROVIDER_OPTIONS.find((option) => option.id === provider)?.defaultModel ?? "gpt-5.4-mini";
}

function normalizeStoredModel(provider: AIProvider, model: string | undefined): string {
  const trimmed = model?.trim() ?? "";
  if (!trimmed) return getDefaultModel(provider);
  return AI_MODEL_MIGRATIONS[provider]?.[trimmed] ?? trimmed;
}

export function getSelectedModel(settings: AISettingsState): string {
  return normalizeStoredModel(settings.provider, settings.models[settings.provider]);
}

export function isPresetModel(provider: AIProvider, model: string): boolean {
  return AI_MODEL_PRESETS[provider].some((entry) => entry.id === model);
}

export function getModelLabel(provider: AIProvider, model: string): string {
  return AI_MODEL_PRESETS[provider].find((entry) => entry.id === model)?.label ?? model;
}

function emptyKeys(): Record<AIProvider, string> {
  return { openai: "", anthropic: "", gemini: "", xai: "", deepseek: "" };
}

function defaultModels(): Record<AIProvider, string> {
  return {
    openai: getDefaultModel("openai"),
    anthropic: getDefaultModel("anthropic"),
    gemini: getDefaultModel("gemini"),
    xai: getDefaultModel("xai"),
    deepseek: getDefaultModel("deepseek")
  };
}

export function loadAISettings(): AISettingsState {
  const fallback: AISettingsState = { provider: "openai", models: defaultModels(), keys: emptyKeys() };

  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) {
      return { ...fallback, keys: { ...fallback.keys, openai: localStorage.getItem("rh-ai-key") || "" } };
    }

    const parsed = JSON.parse(raw) as Partial<AISettingsState> & { model?: string };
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
