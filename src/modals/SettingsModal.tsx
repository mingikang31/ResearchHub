import { type ReactNode, useCallback, useEffect, useState } from "react";
import type { AIModelOption, AIProvider, DuplicateGroup, LibraryLocation, WatchFolderRecord } from "../types";
import {
  AI_MODEL_PRESETS,
  AI_PROVIDER_OPTIONS,
  type AISettingsState,
  getCachedModelList,
  getDefaultModel,
  getModelOptions,
  getSelectedModel,
  saveModelList
} from "../lib/ai";
import type { ThemePreference } from "../lib/view";
import { formatDate, formatRelative } from "../lib/format";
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
  const [location, setLocation] = useState<LibraryLocation | null>(null);
  const [modelList, setModelList] = useState<{ fetchedAt: string; models: AIModelOption[] } | null>(() =>
    getCachedModelList(ai.provider)
  );
  const [refreshing, setRefreshing] = useState(false);
  const [refreshError, setRefreshError] = useState("");
  const [keyCheck, setKeyCheck] = useState<{ state: "idle" | "checking" | "ok" | "bad"; message: string }>({
    state: "idle",
    message: ""
  });
  const selectedModel = getSelectedModel(ai);
  const modelOptions: AIModelOption[] = modelList?.models ?? getModelOptions(ai.provider);
  // A model chosen earlier stays selectable even if the latest list doesn't include it.
  const knownModel =
    modelOptions.find((entry) => entry.id === selectedModel) ??
    AI_MODEL_PRESETS[ai.provider].find((entry) => entry.id === selectedModel);
  const shownModels = knownModel && !modelOptions.includes(knownModel) ? [knownModel, ...modelOptions] : modelOptions;
  const showCustom = customMode || !knownModel;
  const providerKey = ai.keys[ai.provider]?.trim() ?? "";

  const loadLocation = useCallback(() => {
    let cancelled = false;
    window.researchAPI
      .getLibraryLocation()
      .then((value) => !cancelled && setLocation(value))
      .catch(() => undefined);
    return () => {
      cancelled = true;
    };
  }, []);

  useEffect(() => {
    if (!props.isOpen || tab !== "general") return;
    return loadLocation();
  }, [props.isOpen, tab, loadLocation]);

  const refreshModels = useCallback(
    async (provider: AIProvider, key: string) => {
      if (!key) return;
      setRefreshing(true);
      setRefreshError("");
      try {
        const models = await window.researchAPI.listAIModels(provider, key);
        if (!models.length) throw new Error("The provider returned no chat models for this key.");
        saveModelList(provider, models);
        setModelList(getCachedModelList(provider));
      } catch (error) {
        setRefreshError(error instanceof Error ? error.message.replace(/^Error invoking remote method '[^']+': (Error: )?/, "") : String(error));
      } finally {
        setRefreshing(false);
      }
    },
    []
  );

  // Show the right list when the provider changes, and fetch a fresh one when the
  // cached copy is missing or more than a day old.
  useEffect(() => {
    setModelList(getCachedModelList(ai.provider));
    setRefreshError("");
  }, [ai.provider]);

  useEffect(() => {
    if (!props.isOpen || tab !== "ai" || !providerKey) return;
    const cached = getCachedModelList(ai.provider);
    const stale = !cached || Date.now() - new Date(cached.fetchedAt).getTime() > 24 * 60 * 60 * 1000;
    if (!stale) return;
    const timer = window.setTimeout(() => void refreshModels(ai.provider, providerKey), 600);
    return () => window.clearTimeout(timer);
  }, [props.isOpen, tab, ai.provider, providerKey, refreshModels]);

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
              <h3>Library location</h3>
              <p>
                Your PDFs, notes and library data are stored on this Mac in the folder below — the same folder whether
                you run ResearchHub from Applications or from source. Deleting the app does not delete it.
              </p>
              <div className="library-location">
                <code className="library-path" title={location?.root}>{location?.displayRoot ?? "…"}</code>
                <button className="btn btn-secondary btn-sm" onClick={() => void window.researchAPI.revealLibrary("root")}>
                  <IconFolder size={13} /> Show in Finder
                </button>
              </div>
              {location && (
                <div className="settings-list" style={{ marginTop: 10 }}>
                  <div className="settings-list-item">
                    <div className="grow">
                      <strong>papers/</strong>
                      <span>
                        {location.pdfCount} PDF{location.pdfCount === 1 ? "" : "s"} · {formatBytes(location.pdfBytes)}
                      </span>
                    </div>
                    <button className="btn btn-ghost btn-sm" onClick={() => void window.researchAPI.revealLibrary("papers")}>
                      Open
                    </button>
                  </div>
                  <div className="settings-list-item">
                    <div className="grow">
                      <strong>notebooks/</strong>
                      <span>Markdown notes, one folder per notebook</span>
                    </div>
                    <button className="btn btn-ghost btn-sm" onClick={() => void window.researchAPI.revealLibrary("notes")}>
                      Open
                    </button>
                  </div>
                  <div className="settings-list-item">
                    <div className="grow">
                      <strong>researchhub-data.json</strong>
                      <span>Titles, authors, categories, highlights and sticky notes</span>
                    </div>
                  </div>
                </div>
              )}
              <h3 style={{ marginTop: 28 }}>Appearance</h3>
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
                      onChange={(event) => {
                        props.setOpenAlexKey(event.target.value);
                        setKeyCheck({ state: "idle", message: "" });
                      }}
                    />
                    {props.openAlexKey.trim() ? (
                      <button
                        className="btn btn-secondary"
                        disabled={keyCheck.state === "checking"}
                        onClick={async (event) => {
                          event.preventDefault();
                          setKeyCheck({ state: "checking", message: "Checking with OpenAlex…" });
                          try {
                            const result = await window.researchAPI.checkOpenAlexKey(props.openAlexKey);
                            setKeyCheck({ state: result.ok ? "ok" : "bad", message: result.message });
                          } catch (error) {
                            setKeyCheck({ state: "bad", message: error instanceof Error ? error.message : String(error) });
                          }
                        }}
                      >
                        Test key
                      </button>
                    ) : (
                      <button className="btn btn-secondary" onClick={() => props.onOpenExternal("https://openalex.org/settings/api")}>
                        Get a key
                      </button>
                    )}
                  </div>
                  {keyCheck.message && (
                    <span className={`field-hint ${keyCheck.state === "bad" ? "error" : keyCheck.state === "ok" ? "ok" : ""}`}>
                      {keyCheck.message}
                    </span>
                  )}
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
              <DeleteLibrarySection
                location={location}
                onRefreshLocation={loadLocation}
                onGoToBackup={() => setTab("backup")}
              />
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
                    {shownModels.map((model) => (
                      <option key={model.id} value={model.id}>
                        {model.label === model.id ? model.id : `${model.label}  ·  ${model.id}`}
                      </option>
                    ))}
                    <option value={CUSTOM}>Custom model ID…</option>
                  </select>
                </label>
                <div className="model-list-status">
                  <span className={refreshError ? "error" : ""}>
                    {refreshing
                      ? "Checking which models your key can use…"
                      : refreshError
                        ? refreshError
                        : modelList
                          ? `${modelList.models.length} models available to your key · updated ${formatRelative(modelList.fetchedAt).replace(/^Just now$/, "just now")}`
                          : providerKey
                            ? "Built-in list"
                            : "Built-in list · add a key below to load every model your account can use"}
                  </span>
                  <button
                    className="btn btn-ghost btn-sm"
                    disabled={!providerKey || refreshing}
                    title={providerKey ? "Fetch the current model list from the provider" : "Add an API key first"}
                    onClick={() => void refreshModels(ai.provider, providerKey)}
                  >
                    {refreshing ? "Refreshing…" : "Refresh models"}
                  </button>
                </div>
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
                      {option.label}
                    </span>
                    <div style={{ display: "flex", gap: 8, alignItems: "center" }}>
                      <input
                        className="input"
                        type="password"
                        value={ai.keys[option.id] ?? ""}
                        placeholder={option.keyPlaceholder}
                        onChange={(event) =>
                          setAI((current) => ({ ...current, keys: { ...current.keys, [option.id]: event.target.value } }))
                        }
                      />
                      {ai.keys[option.id]?.trim() ? (
                        <span className="key-status ok">Set</span>
                      ) : (
                        <button
                          type="button"
                          className="btn btn-ghost btn-sm"
                          style={{ whiteSpace: "nowrap" }}
                          onClick={(event) => {
                            event.preventDefault();
                            props.onOpenExternal(option.keyUrl);
                          }}
                        >
                          Get a key
                        </button>
                      )}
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

const CONFIRM_WORD = "DELETE";

function plural(count: number, word: string): string {
  return `${count} ${word}${count === 1 ? "" : "s"}`;
}

/** Removes per-paper UI state, and with `everything` all of ResearchHub's saved settings and keys. */
function clearLocalSettings(everything: boolean) {
  const keys: string[] = [];
  for (let index = 0; index < localStorage.length; index += 1) {
    const key = localStorage.key(index);
    if (key && (key.startsWith("rh-last-page:") || (everything && key.startsWith("rh-")))) keys.push(key);
  }
  keys.forEach((key) => localStorage.removeItem(key));
}

function DeleteLibrarySection({
  location,
  onRefreshLocation,
  onGoToBackup
}: {
  location: LibraryLocation | null;
  onRefreshLocation: () => void;
  onGoToBackup: () => void;
}) {
  const [open, setOpen] = useState(false);
  const [typed, setTyped] = useState("");
  const [alsoSettings, setAlsoSettings] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const confirmed = typed.trim() === CONFIRM_WORD;

  const cancel = () => {
    setOpen(false);
    setTyped("");
    setAlsoSettings(false);
    setError("");
  };

  const deleteEverything = async () => {
    if (!confirmed || busy) return;
    setBusy(true);
    setError("");
    try {
      const result = await window.researchAPI.resetLibrary();
      clearLocalSettings(alsoSettings);
      const message = result.trashedFolder
        ? `Library deleted. It's in the Trash as “${result.trashedFolder}” until you empty the Trash.`
        : "Library deleted.";
      sessionStorage.setItem(
        "rh-flash",
        JSON.stringify({ message: alsoSettings ? `${message} Settings and API keys were reset.` : message, tone: "success" })
      );
      // Start fresh: every view reloads from the now-empty library.
      window.location.reload();
    } catch (reason) {
      setError(
        reason instanceof Error ? reason.message.replace(/^Error invoking remote method '[^']+': (Error: )?/, "") : String(reason)
      );
      setBusy(false);
    }
  };

  return (
    <section className="danger-zone" aria-labelledby="danger-zone-title">
      <h3 id="danger-zone-title">Delete all papers and data</h3>
      {!open ? (
        <>
          <p>
            Removes every paper, PDF, highlight, sticky note, category and notebook note from this Mac, leaving an empty
            library. Want a copy first?{" "}
            <button type="button" className="link-btn" onClick={onGoToBackup}>
              Create a backup
            </button>
            .
          </p>
          <button
            type="button"
            className="btn btn-danger"
            onClick={() => {
              setOpen(true);
              onRefreshLocation();
            }}
          >
            <IconTrash size={14} /> Delete all papers and data…
          </button>
        </>
      ) : (
        <div className="danger-confirm">
          <p>
            <strong>This deletes:</strong>
          </p>
          <ul className="danger-list">
            <li>{location ? plural(location.paperRecords, "paper") : "All papers"}</li>
            <li>{location ? `${plural(location.pdfCount, "PDF file")} (${formatBytes(location.pdfBytes)})` : "All PDF files"}</li>
            <li>
              {location
                ? location.highlightCount === 1
                  ? "1 highlight or sticky note"
                  : `${location.highlightCount} highlights and sticky notes`
                : "All highlights and sticky notes"}
            </li>
            <li>{location ? `${location.categoryCount} ${location.categoryCount === 1 ? "category" : "categories"}` : "All categories"}</li>
            <li>{location ? plural(location.noteFiles, "notebook note") : "All notebook notes"}</li>
          </ul>
          <p className="subtle">
            Everything goes to the Trash in one folder named “ResearchHub library (deleted <i>date</i>)”. Until you empty
            the Trash you can get it back: quit ResearchHub, then move that folder’s contents back into{" "}
            <code>{location?.displayRoot ?? "~/Library/Application Support/researchhub"}</code>.
          </p>
          <label className="check-row">
            <input type="checkbox" checked={alsoSettings} onChange={(event) => setAlsoSettings(event.target.checked)} />
            <span>
              Also reset settings: appearance, layout, OpenAlex key and AI API keys. Keys are erased, not moved to the Trash.
            </span>
          </label>
          <label className="field">
            <span className="field-label">
              Type <strong className="danger-word">{CONFIRM_WORD}</strong> to confirm
            </span>
            <input
              className="input danger-input"
              value={typed}
              autoFocus
              spellCheck={false}
              autoComplete="off"
              placeholder={CONFIRM_WORD}
              aria-label={`Type ${CONFIRM_WORD} to confirm`}
              onChange={(event) => setTyped(event.target.value)}
            />
          </label>
          {error && <p className="field-hint error">{error}</p>}
          <div className="danger-actions">
            <button type="button" className="btn btn-secondary" disabled={busy} onClick={cancel}>
              Cancel
            </button>
            <button type="button" className="btn btn-danger" disabled={!confirmed || busy} onClick={() => void deleteEverything()}>
              <IconTrash size={14} /> {busy ? "Deleting…" : "Delete everything"}
            </button>
          </div>
        </div>
      )}
    </section>
  );
}

function formatBytes(bytes: number): string {
  if (bytes < 1024 * 1024) return `${Math.max(0, Math.round(bytes / 1024))} KB`;
  if (bytes < 1024 * 1024 * 1024) return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
  return `${(bytes / (1024 * 1024 * 1024)).toFixed(2)} GB`;
}
