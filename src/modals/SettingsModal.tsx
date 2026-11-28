import { type ReactNode, useState } from "react";
import type { AIProvider, DuplicateGroup, WatchFolderRecord } from "../types";
import {
  AI_MODEL_PRESETS,
  AI_PROVIDER_OPTIONS,
  type AISettingsState,
  getDefaultModel,
  getSelectedModel,
  isPresetModel
} from "../lib/ai";
import type { ThemePreference } from "../lib/view";
import { formatDate } from "../lib/format";
import { Modal, Segmented } from "../components/ui";
import { IconFolder, IconLayers, IconMoon, IconSettings, IconSparkle, IconDownload, IconTrash } from "../components/icons";

export type SettingsTab = "general" | "ai" | "watch" | "duplicates" | "backup";

const CUSTOM = "__custom__";

type SettingsModalProps = {
  isOpen: boolean;
  tab: SettingsTab;
  setTab: (tab: SettingsTab) => void;
  onClose: () => void;
  theme: ThemePreference;
  setTheme: (theme: ThemePreference) => void;
  openAlexKey: string;
  setOpenAlexKey: (value: string) => void;
  onOpenExternal: (url: string) => void;
  ai: AISettingsState;
  setAI: (updater: (current: AISettingsState) => AISettingsState) => void;
  watchFolders: WatchFolderRecord[];
  onAddWatchFolder: () => void;
  onRemoveWatchFolder: (id: string) => void;
  duplicates: DuplicateGroup[];
  onMergeDuplicate: (canonicalId: string, duplicateIds: string[]) => void;
  onCreateBackup: (passphrase?: string) => void;
  onRestoreBackup: (passphrase?: string) => void;
};

export function SettingsModal(props: SettingsModalProps) {
  const { tab, setTab, ai, setAI } = props;
  const [passphrase, setPassphrase] = useState("");
  const [customMode, setCustomMode] = useState(false);
  const selectedModel = getSelectedModel(ai);
  const showCustom = customMode || !isPresetModel(ai.provider, selectedModel);

  const tabs: Array<{ id: SettingsTab; label: string; icon: ReactNode; count?: number }> = [
    { id: "general", label: "General", icon: <IconSettings size={15} /> },
    { id: "ai", label: "AI models", icon: <IconSparkle size={15} /> },
    { id: "watch", label: "Watch folders", icon: <IconFolder size={15} />, count: props.watchFolders.length },
    { id: "duplicates", label: "Duplicates", icon: <IconLayers size={15} />, count: props.duplicates.length },
    { id: "backup", label: "Backup", icon: <IconDownload size={15} /> }
  ];

  const setModel = (model: string) =>
    setAI((current) => ({ ...current, models: { ...current.models, [current.provider]: model } }));

  return (
    <Modal isOpen={props.isOpen} onClose={props.onClose} title="Settings" size="lg">
      <div className="settings-layout">
        <nav className="settings-nav">
          {tabs.map((entry) => (
            <button key={entry.id} className={`nav-item ${tab === entry.id ? "active" : ""}`} onClick={() => setTab(entry.id)}>
              {entry.icon}
              <span className="nav-label">{entry.label}</span>
              {entry.count ? <span className="nav-count">{entry.count}</span> : null}
            </button>
          ))}
        </nav>

        <div className="settings-section">
          {tab === "general" && (
            <>
              <h3>Appearance</h3>
              <p>Follow your Mac’s appearance, or pick one.</p>
              <Segmented<ThemePreference>
                value={props.theme}
                onChange={props.setTheme}
                options={[
                  { value: "system", label: "System" },
                  { value: "light", label: "Light" },
                  { value: "dark", label: <><IconMoon size={12} /> Dark</> }
                ]}
              />
              <h3 style={{ marginTop: 28 }}>Discover sources</h3>
              <p>
                arXiv, PubMed, Crossref and ORCID need no setup. OpenAlex limits anonymous use to a small shared daily
                budget; a free personal key raises it. The key stays on this Mac and is sent only to OpenAlex.
              </p>
              <div className="form-stack">
                <label className="field">
                  <span className="field-label">OpenAlex key</span>
                  <div style={{ display: "flex", gap: 8 }}>
                    <input
                      className="input"
                      type="password"
                      value={props.openAlexKey}
                      placeholder="Optional"
                      onChange={(event) => props.setOpenAlexKey(event.target.value)}
                    />
                    <button className="btn btn-secondary" onClick={() => props.onOpenExternal("https://openalex.org/settings/api")}>
                      Get a key
                    </button>
                  </div>
                </label>
              </div>
              <h3 style={{ marginTop: 28 }}>Keyboard shortcuts</h3>
              <div className="settings-list" style={{ marginTop: 10 }}>
                {[
                  ["Add PDF", "⌘O"],
                  ["Library · Notebooks · Search · Explorer · Assistant · Discover", "⌘1 – ⌘6"],
                  ["Filter the library", "/"],
                  ["Search everything", "⌘K"],
                  ["New note · Save note", "⌘N · ⌘S"],
                  ["Toggle sidebar", "⌘\\"],
                  ["Zoom PDF", "+ / − / 0, or pinch"]
                ].map(([label, keys]) => (
                  <div key={label} className="settings-list-item">
                    <div className="grow">{label}</div>
                    <span className="kbd" style={{ height: 20 }}>{keys}</span>
                  </div>
                ))}
              </div>
            </>
          )}

          {tab === "ai" && (
            <>
              <h3>AI models</h3>
              <p>Bring your own API key. Keys are stored locally on this Mac and sent only to the provider you choose.</p>
              <div className="form-stack">
                <label className="field">
                  <span className="field-label">Provider</span>
                  <select
                    className="select"
                    value={ai.provider}
                    onChange={(event) => {
                      setCustomMode(false);
                      setAI((current) => ({ ...current, provider: event.target.value as AIProvider }));
                    }}
                  >
                    {AI_PROVIDER_OPTIONS.map((option) => (
                      <option key={option.id} value={option.id}>
                        {option.label}
                      </option>
                    ))}
                  </select>
                </label>
                <label className="field">
                  <span className="field-label">Model</span>
                  <select
                    className="select"
                    value={showCustom ? CUSTOM : selectedModel}
                    onChange={(event) => {
                      const next = event.target.value;
                      setCustomMode(next === CUSTOM);
                      setModel(next === CUSTOM ? "" : next);
                    }}
                  >
                    {AI_MODEL_PRESETS[ai.provider].map((model) => (
                      <option key={model.id} value={model.id}>
                        {model.label}
                      </option>
                    ))}
                    <option value={CUSTOM}>Custom model ID…</option>
                  </select>
                </label>
                {showCustom && (
                  <label className="field">
                    <span className="field-label">Model ID</span>
                    <input
                      className="input"
                      value={ai.models[ai.provider]}
                      autoFocus={customMode}
                      placeholder={`e.g. ${getDefaultModel(ai.provider)}`}
                      onChange={(event) => setModel(event.target.value)}
                    />
                  </label>
                )}
                <div className="form-divider" />
                {AI_PROVIDER_OPTIONS.map((option) => (
                  <label key={option.id} className="field">
                    <span className="field-label" style={{ display: "flex", gap: 6, alignItems: "center" }}>
                      {option.label.split(" ")[0]}
                    </span>
                    <div style={{ display: "flex", gap: 8, alignItems: "center" }}>
                      <input
                        className="input"
                        type="password"
                        value={ai.keys[option.id]}
                        placeholder={option.keyPlaceholder}
                        onChange={(event) =>
                          setAI((current) => ({ ...current, keys: { ...current.keys, [option.id]: event.target.value } }))
                        }
                      />
                      <span className={`key-status ${ai.keys[option.id].trim() ? "ok" : ""}`}>
                        {ai.keys[option.id].trim() ? "Set" : "None"}
                      </span>
                    </div>
                  </label>
                ))}
              </div>
            </>
          )}

          {tab === "watch" && (
            <>
              <h3>Watch folders</h3>
              <p>New PDFs saved into these folders are imported automatically.</p>
              {props.watchFolders.length > 0 && (
                <div className="settings-list" style={{ marginBottom: 12 }}>
                  {props.watchFolders.map((folder) => (
                    <div key={folder.id} className="settings-list-item">
                      <IconFolder size={15} />
                      <div className="grow">
                        <strong title={folder.folderPath}>{folder.folderPath}</strong>
                        <span>
                          {folder.importedCount} imported
                          {folder.lastImportedAt ? ` · last on ${formatDate(folder.lastImportedAt)}` : ""}
                        </span>
                      </div>
                      <button className="icon-btn" title="Stop watching" onClick={() => props.onRemoveWatchFolder(folder.id)}>
                        <IconTrash size={14} />
                      </button>
                    </div>
                  ))}
                </div>
              )}
              <button className="btn btn-secondary" onClick={props.onAddWatchFolder}>
                <IconFolder size={14} /> Add folder…
              </button>
            </>
          )}

          {tab === "duplicates" && (
            <>
              <h3>Duplicate review</h3>
              <p>Papers that share a DOI or a near-identical title. Merging keeps the suggested record and removes the others.</p>
              {props.duplicates.length === 0 ? (
                <p className="subtle">No likely duplicates right now.</p>
              ) : (
                <div className="settings-list">
                  {props.duplicates.map((group) => (
                    <div key={group.id} className="settings-list-item">
                      <div className="grow">
                        <strong title={group.suggestion.title}>{group.suggestion.title}</strong>
                        <span>
                          {group.reason === "doi" ? "Same DOI" : "Similar title"} · {group.paperIds.length} copies · {group.confidence} confidence
                          {group.differingFields.length ? ` · differs in ${group.differingFields.join(", ")}` : ""}
                        </span>
                      </div>
                      <button
                        className="btn btn-secondary btn-sm"
                        onClick={() =>
                          props.onMergeDuplicate(
                            group.canonicalPaperId,
                            group.paperIds.filter((id) => id !== group.canonicalPaperId)
                          )
                        }
                      >
                        Merge
                      </button>
                    </div>
                  ))}
                </div>
              )}
            </>
          )}

          {tab === "backup" && (
            <>
              <h3>Backup & restore</h3>
              <p>Export your papers, notes and settings into a single file. Add a passphrase to encrypt it.</p>
              <div className="form-stack">
                <label className="field">
                  <span className="field-label">Passphrase</span>
                  <input
                    className="input"
                    type="password"
                    value={passphrase}
                    placeholder="Optional"
                    onChange={(event) => setPassphrase(event.target.value)}
                  />
                </label>
                <div style={{ display: "flex", gap: 8 }}>
                  <button className="btn btn-primary" onClick={() => props.onCreateBackup(passphrase || undefined)}>
                    Create backup…
                  </button>
                  <button className="btn btn-secondary" onClick={() => props.onRestoreBackup(passphrase || undefined)}>
                    Restore from backup…
                  </button>
                </div>
                <p className="subtle" style={{ fontSize: 12 }}>Restoring replaces your current library and notes.</p>
              </div>
            </>
          )}
        </div>
      </div>
    </Modal>
  );
}
