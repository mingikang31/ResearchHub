import { Modal } from "../Modal";
import type { AIProvider } from "../types";

const AI_PROVIDER_OPTIONS: Array<{
  id: AIProvider;
  label: string;
  defaultModel: string;
  keyPlaceholder: string;
}> = [
  { id: "openai",    label: "OpenAI ChatGPT",   defaultModel: "gpt-4o-mini",               keyPlaceholder: "sk-…" },
  { id: "anthropic", label: "Anthropic Claude",  defaultModel: "claude-3-5-sonnet-latest",  keyPlaceholder: "sk-ant-…" },
  { id: "gemini",    label: "Google Gemini",     defaultModel: "gemini-2.0-flash",          keyPlaceholder: "AI Studio API key" },
  { id: "xai",       label: "xAI Grok",          defaultModel: "grok-2-latest",             keyPlaceholder: "xAI API key" },
  { id: "deepseek",  label: "DeepSeek",          defaultModel: "deepseek-chat",             keyPlaceholder: "DeepSeek API key" },
];

type AISettingsModalProps = {
  isOpen: boolean;
  provider: AIProvider;
  model: string;
  keys: Record<AIProvider, string>;
  onProviderChange: (p: AIProvider) => void;
  onModelChange: (m: string) => void;
  onKeyChange: (provider: AIProvider, value: string) => void;
  onClose: () => void;
};

export function AISettingsModal({
  isOpen, provider, model, keys,
  onProviderChange, onModelChange, onKeyChange, onClose,
}: AISettingsModalProps) {
  const currentProvider = AI_PROVIDER_OPTIONS.find(p => p.id === provider);

  return (
    <Modal isOpen={isOpen} onClose={onClose} title="AI Settings">
      <div className="modal-form">
        {/* Provider */}
        <label className="modal-field">
          <span className="field-label">Provider</span>
          <select value={provider} onChange={e => onProviderChange(e.target.value as AIProvider)}>
            {AI_PROVIDER_OPTIONS.map(p => (
              <option key={p.id} value={p.id}>{p.label}</option>
            ))}
          </select>
        </label>

        {/* Model override */}
        <label className="modal-field">
          <span className="field-label">Model</span>
          <input
            type="text"
            value={model}
            onChange={e => onModelChange(e.target.value)}
            placeholder={currentProvider?.defaultModel ?? "Model name"}
          />
        </label>

        <div className="modal-divider" />
        <p className="field-hint">Configure API keys for providers you want to use. Keys are stored locally.</p>

        {/* Keys for all providers */}
        {AI_PROVIDER_OPTIONS.map(p => (
          <label key={p.id} className="modal-field">
            <span className="field-label">{p.label} API Key</span>
            <input
              type="password"
              value={keys[p.id]}
              onChange={e => onKeyChange(p.id, e.target.value)}
              placeholder={p.keyPlaceholder}
              autoComplete="off"
            />
          </label>
        ))}

        <div className="modal-actions">
          <button className="btn-primary" onClick={onClose}>Done</button>
        </div>
      </div>
    </Modal>
  );
}
