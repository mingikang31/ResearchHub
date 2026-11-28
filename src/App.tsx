import { type WheelEvent, useCallback, useEffect, useMemo, useRef, useState } from "react";
import ReactMarkdown from "react-markdown";
import remarkGfm from "remark-gfm";
import remarkMath from "remark-math";
import rehypeKatex from "rehype-katex";
import { Document, Page, pdfjs } from "react-pdf";
import "react-pdf/dist/Page/AnnotationLayer.css";
import "react-pdf/dist/Page/TextLayer.css";
import workerSrc from "pdfjs-dist/build/pdf.worker.min.mjs?url";
import type {
  AIAnswer,
  AIProvider,
  Category,
  CitationGraph,
  DiscoveryItem,
  DuplicateGroup,
  LibrarySearchResult,
  NoteLinkGraph,
  PaperPatch,
  PaperRecord,
  SavedSearch,
  ScholarlyResult,
  WatchFolderRecord,
} from "./types";
import { Spinner } from "./Spinner";
import { Modal } from "./Modal";
import { renderNotebookContent } from "./notebookLinks";
import {
  sortCategoriesForDisplay,
  sortPapersAlphabetically,
  sortStringsAlphabetically
} from "./sorting";
import { KnowledgeSearchView } from "./views/KnowledgeSearchView";
import { ExplorerView } from "./views/ExplorerView";

type ViewMode = "library" | "notebooks" | "search" | "explorer" | "ai";
type PaperModalMode = "edit" | "import";
type SearchMode = "library" | "semantic" | "scholarly" | "discovery";

pdfjs.GlobalWorkerOptions.workerSrc = workerSrc;

const PDF_RENDER_OPTIONS = {
  cMapUrl: "/cmaps/",
  cMapPacked: true,
  standardFontDataUrl: "/standard_fonts/",
  verbosity: pdfjs.VerbosityLevel.ERRORS
} as const;

const PDF_ZOOM_MIN = 0.6;
const PDF_ZOOM_MAX = 2.4;
const PDF_ZOOM_STEP = 0.2;

function clampPdfZoomScale(value: number): number {
  return Math.min(PDF_ZOOM_MAX, Math.max(PDF_ZOOM_MIN, Math.round(value * 100) / 100));
}

const CATEGORY_COLOR_PALETTE = [
  "#ef4444",
  "#f97316",
  "#f59e0b",
  "#eab308",
  "#84cc16",
  "#22c55e",
  "#14b8a6",
  "#06b6d4",
  "#3b82f6",
  "#8b5cf6"
] as const;

const DEFAULT_CATEGORY_COLOR = CATEGORY_COLOR_PALETTE[8];

function normalizeCategoryColor(value?: string): string {
  if (!value) {
    return DEFAULT_CATEGORY_COLOR;
  }

  const match = CATEGORY_COLOR_PALETTE.find(
    (color) => color.toLowerCase() === value.toLowerCase()
  );

  return match ?? DEFAULT_CATEGORY_COLOR;
}

const AI_PROVIDER_OPTIONS: Array<{
  id: AIProvider;
  label: string;
  defaultModel: string;
  keyPlaceholder: string;
}> = [
  {
    id: "openai",
    label: "OpenAI ChatGPT",
    defaultModel: "gpt-5.4-mini",
    keyPlaceholder: "OpenAI API key"
  },
  {
    id: "anthropic",
    label: "Anthropic Claude",
    defaultModel: "claude-sonnet-4-20250514",
    keyPlaceholder: "Anthropic API key"
  },
  {
    id: "gemini",
    label: "Google Gemini",
    defaultModel: "gemini-2.5-flash",
    keyPlaceholder: "Google AI Studio API key"
  },
  {
    id: "xai",
    label: "xAI Grok",
    defaultModel: "grok-4",
    keyPlaceholder: "xAI API key"
  },
  {
    id: "deepseek",
    label: "DeepSeek",
    defaultModel: "deepseek-chat",
    keyPlaceholder: "DeepSeek API key"
  }
];

const AI_MODEL_PRESETS: Record<AIProvider, Array<{ id: string; label: string }>> = {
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
  gemini: {
    "gemini-2.0-flash": "gemini-2.5-flash"
  },
  xai: {
    "grok-2-latest": "grok-4"
  }
};

type AIKeyMap = Record<AIProvider, string>;
type AIModelMap = Record<AIProvider, string>;

type AISettingsState = {
  provider: AIProvider;
  models: AIModelMap;
  keys: AIKeyMap;
};

type ResearchAPI = Window["researchAPI"];
type AsyncResearchMethod = {
  [K in keyof ResearchAPI]: ResearchAPI[K] extends (...args: any[]) => Promise<any> ? K : never;
}[keyof ResearchAPI];

const AI_SETTINGS_STORAGE_KEY = "rh-ai-settings-v1";
const CUSTOM_MODEL_SENTINEL = "__custom_model__";
const RESEARCH_API_BRIDGE_HINT =
  "Electron IPC bridge is unavailable. Restart the app. If it keeps happening, rebuild the app and relaunch it.";

function getDefaultModel(provider: AIProvider): string {
  return AI_PROVIDER_OPTIONS.find((option) => option.id === provider)?.defaultModel ?? "gpt-5.4-mini";
}

function getDefaultAIModels(): AIModelMap {
  return {
    openai: getDefaultModel("openai"),
    anthropic: getDefaultModel("anthropic"),
    gemini: getDefaultModel("gemini"),
    xai: getDefaultModel("xai"),
    deepseek: getDefaultModel("deepseek")
  };
}

function getEmptyAIKeys(): AIKeyMap {
  return {
    openai: "",
    anthropic: "",
    gemini: "",
    xai: "",
    deepseek: ""
  };
}

function normalizeStoredModel(provider: AIProvider, model: string | undefined): string {
  const trimmed = model?.trim() ?? "";
  if (!trimmed) {
    return getDefaultModel(provider);
  }

  return AI_MODEL_MIGRATIONS[provider]?.[trimmed] ?? trimmed;
}

function getSelectedAIModel(settings: AISettingsState): string {
  return normalizeStoredModel(settings.provider, settings.models[settings.provider]);
}

function isCustomAIModel(provider: AIProvider, model: string): boolean {
  return !AI_MODEL_PRESETS[provider].some((entry) => entry.id === model);
}

function loadAISettings(): AISettingsState {
  const fallback: AISettingsState = {
    provider: "openai",
    models: getDefaultAIModels(),
    keys: getEmptyAIKeys()
  };

  try {
    const raw = localStorage.getItem(AI_SETTINGS_STORAGE_KEY);
    if (!raw) {
      const legacyOpenAIKey = localStorage.getItem("rh-ai-key") || "";
      return {
        ...fallback,
        keys: {
          ...fallback.keys,
          openai: legacyOpenAIKey
        }
      };
    }

    const parsed = JSON.parse(raw) as Partial<AISettingsState> & {
      model?: string;
      models?: Partial<AIModelMap>;
    };
    const provider =
      AI_PROVIDER_OPTIONS.find((option) => option.id === parsed.provider)?.id ?? fallback.provider;
    const keys = {
      ...fallback.keys,
      ...(parsed.keys ?? {})
    };
    const storedModels: Partial<AIModelMap> = parsed.models ?? {};
    const models: AIModelMap = {
      openai: normalizeStoredModel("openai", storedModels.openai ?? (provider === "openai" ? parsed.model : undefined)),
      anthropic: normalizeStoredModel("anthropic", storedModels.anthropic ?? (provider === "anthropic" ? parsed.model : undefined)),
      gemini: normalizeStoredModel("gemini", storedModels.gemini ?? (provider === "gemini" ? parsed.model : undefined)),
      xai: normalizeStoredModel("xai", storedModels.xai ?? (provider === "xai" ? parsed.model : undefined)),
      deepseek: normalizeStoredModel("deepseek", storedModels.deepseek ?? (provider === "deepseek" ? parsed.model : undefined))
    };

    return {
      provider,
      models,
      keys
    };
  } catch {
    return fallback;
  }
}

function normalizeResearchAPIError(channel: string, error: unknown): Error {
  if (error instanceof Error && error.message.includes("sendWithPromise")) {
    return new Error(`Failed to call Electron IPC channel "${channel}". ${RESEARCH_API_BRIDGE_HINT}`);
  }

  if (error instanceof Error) {
    return error;
  }

  return new Error(`Failed to call Electron IPC channel "${channel}". ${RESEARCH_API_BRIDGE_HINT}`);
}

async function waitForResearchAPI(maxWaitMs = 5000): Promise<ResearchAPI> {
  const startTime = Date.now();

  while (Date.now() - startTime < maxWaitMs) {
    if (typeof window !== "undefined" && window.researchAPI) {
      console.log("[App] ResearchAPI is ready");
      return window.researchAPI;
    }

    // Wait 50ms before checking again
    await new Promise(resolve => setTimeout(resolve, 50));
  }

  throw new Error(`${RESEARCH_API_BRIDGE_HINT} (waited ${maxWaitMs}ms)`);
}

function getResearchAPI(): ResearchAPI {
  if (typeof window === "undefined" || !window.researchAPI) {
    throw new Error(RESEARCH_API_BRIDGE_HINT);
  }

  return window.researchAPI;
}

async function callResearchAPI<K extends AsyncResearchMethod>(
  method: K,
  ...args: Parameters<ResearchAPI[K]>
): Promise<Awaited<ReturnType<ResearchAPI[K]>>> {
  try {
    // Wait for API to be ready before attempting the call
    await waitForResearchAPI();

    const api = getResearchAPI();
    const handler = api[method] as (...params: Parameters<ResearchAPI[K]>) => ReturnType<ResearchAPI[K]>;
    return await handler(...args);
  } catch (error) {
    console.error(`[App] Failed to call ${String(method)}:`, error);
    throw normalizeResearchAPIError(String(method), error);
  }
}

function subscribeResearchMenuEvent(
  channel: string,
  callback: (...args: unknown[]) => void,
  onError?: (error: Error) => void
): () => void {
  try {
    return getResearchAPI().onMenuEvent(channel, callback);
  } catch (error) {
    const normalized = normalizeResearchAPIError(channel, error);
    console.error(normalized);
    onError?.(normalized);
    return () => undefined;
  }
}

/* ── Helpers ────────────────────────────────────────────────────────── */

function formatPaperSubtitle(paper: PaperRecord): string {
  const byline = paper.authors.length
    ? paper.authors.slice(0, 3).join(", ")
    : "Unknown authors";
  const year = paper.year ? ` · ${paper.year}` : "";
  return `${byline}${year}`;
}

function formatReadingTime(seconds: number): string {
  if (seconds < 60) return `${seconds}s`;
  const minutes = Math.floor(seconds / 60);
  if (minutes < 60) return `${minutes}m`;
  const hours = Math.floor(minutes / 60);
  return `${hours}h ${minutes % 60}m`;
}

function formatDate(iso: string): string {
  return new Date(iso).toLocaleDateString("en-US", {
    month: "short",
    day: "numeric",
    year: "numeric",
  });
}

function parseAuthorsInput(input: string): string[] {
  return input
    .split(/[\n,;]/)
    .map((author) => author.trim())
    .filter((author) => author.length > 0)
    .slice(0, 20);
}

function parseYearInput(input: string): number | undefined {
  const trimmed = input.trim();
  if (!trimmed) return undefined;
  if (!/^\d{4}$/.test(trimmed)) return Number.NaN;

  const year = Number(trimmed);
  const maxYear = new Date().getFullYear() + 1;
  if (year < 1900 || year > maxYear) return Number.NaN;
  return year;
}

function renderModelOptions(provider: AIProvider) {
  return AI_MODEL_PRESETS[provider].map((model) => (
    <option key={`${provider}-${model.id}`} value={model.id}>
      {model.label}
    </option>
  ));
}

/* ── App ────────────────────────────────────────────────────────────── */

export default function App() {
  /* state */
  const [papers, setPapers] = useState<PaperRecord[]>([]);
  const [categories, setCategories] = useState<Category[]>([]);
  const [selectedCategoryId, setSelectedCategoryId] = useState<string | null>(null);
  const [selectedPaperId, setSelectedPaperId] = useState<string | null>(null);
  const [viewMode, setViewMode] = useState<ViewMode>("library");
  const [busy, setBusy] = useState(false);
  const [status, setStatus] = useState("");
  const [dragActive, setDragActive] = useState(false);
  const [draggedPaperId, setDraggedPaperId] = useState<string | null>(null);

  /* theme state */
  const [theme, setTheme] = useState<'light' | 'dark'>(() => {
    const saved = localStorage.getItem('rh-theme');
    return (saved as 'light' | 'dark') || 'light';
  });

  /* library view mode state */
  const [libraryViewMode, setLibraryViewMode] = useState<'list' | 'grid'>(() => {
    const saved = localStorage.getItem('rh-library-view');
    return (saved as 'list' | 'grid') || 'list';
  });

  /* category modal */
  const [categoryModalOpen, setCategoryModalOpen] = useState(false);
  const [categoryName, setCategoryName] = useState("");
  const [categoryColor, setCategoryColor] = useState<string>(DEFAULT_CATEGORY_COLOR);
  const [editingCategoryId, setEditingCategoryId] = useState<string | null>(null);

  /* paper edit modal */
  const [paperModalOpen, setPaperModalOpen] = useState(false);
  const [paperModalMode, setPaperModalMode] = useState<PaperModalMode>("edit");
  const [editingPaperId, setEditingPaperId] = useState<string | null>(null);
  const [paperFormCategoryId, setPaperFormCategoryId] = useState("uncategorized");
  const [paperFormTitle, setPaperFormTitle] = useState("");
  const [paperFormYear, setPaperFormYear] = useState("");
  const [paperFormAuthors, setPaperFormAuthors] = useState("");
  const [paperFormAbstract, setPaperFormAbstract] = useState("");
  const [paperFormLink, setPaperFormLink] = useState("");
  const [paperFormDoi, setPaperFormDoi] = useState("");
  const [paperFormIsbn, setPaperFormIsbn] = useState("");
  const [paperFormPublisher, setPaperFormPublisher] = useState("");
  const [paperFormCatalogue, setPaperFormCatalogue] = useState("");
  const [paperFormIssue, setPaperFormIssue] = useState("");
  const [paperFormPages, setPaperFormPages] = useState("");
  const [paperFormSeries, setPaperFormSeries] = useState("");
  const [paperFormCitationBibtex, setPaperFormCitationBibtex] = useState("");
  const paperModalResolveRef = useRef<((saved: boolean) => void) | null>(null);
  const [identifierImportModalOpen, setIdentifierImportModalOpen] = useState(false);
  const [identifierImportValue, setIdentifierImportValue] = useState("");

  /* generic input modal (replaces all prompt() calls) */
  const [inputModalOpen, setInputModalOpen] = useState(false);
  const [inputModalTitle, setInputModalTitle] = useState("");
  const [inputModalValue, setInputModalValue] = useState("");
  const inputModalResolveRef = useRef<((value: string | null) => void) | null>(null);

  /* confirm modal */
  const [confirmModalOpen, setConfirmModalOpen] = useState(false);
  const [confirmModalMessage, setConfirmModalMessage] = useState("");
  const confirmModalResolveRef = useRef<((value: boolean) => void) | null>(null);

  /* search & discovery */
  const [searchMode, setSearchMode] = useState<SearchMode>("library");
  const [searchQuery, setSearchQuery] = useState("");
  const [librarySearchResults, setLibrarySearchResults] = useState<LibrarySearchResult[]>([]);
  const [searchResults, setSearchResults] = useState<ScholarlyResult[]>([]);
  const [discoveryTopic, setDiscoveryTopic] = useState("machine learning");
  const [discoveryResults, setDiscoveryResults] = useState<DiscoveryItem[]>([]);
  const [savedSearches, setSavedSearches] = useState<SavedSearch[]>([]);

  /* AI */
  const [aiQuestion, setAiQuestion] = useState("");
  const [aiSettings, setAiSettings] = useState<AISettingsState>(() => loadAISettings());
  const [aiSettingsModalOpen, setAiSettingsModalOpen] = useState(false);
  const [aiPaperSearchQuery, setAiPaperSearchQuery] = useState("");
  const [aiSelectedPaperId, setAiSelectedPaperId] = useState<string | null>(null);
  const [aiSelectedPaperIds, setAiSelectedPaperIds] = useState<string[]>([]);
  const [aiAnswer, setAiAnswer] = useState<AIAnswer | null>(null);
  const [aiHistory, setAiHistory] = useState<AIAnswer[]>([]);

  /* notebooks */
  const [noteFolders, setNoteFolders] = useState<string[]>([]);
  const [selectedFolder, setSelectedFolder] = useState("");
  const [noteFiles, setNoteFiles] = useState<string[]>([]);
  const [allNoteRefs, setAllNoteRefs] = useState<Array<{ folder: string; fileName: string }>>([]);
  const [noteFilesLoading, setNoteFilesLoading] = useState(false);
  const [selectedNote, setSelectedNote] = useState("");
  const [noteContent, setNoteContent] = useState("# Notes\n");
  const [noteLinkGraph, setNoteLinkGraph] = useState<NoteLinkGraph>({ links: [], backlinks: [] });
  const noteAutoSaveRef = useRef<NodeJS.Timeout | null>(null);
  const lastSelectedNoteByFolderRef = useRef<Record<string, string>>({});

  /* workspace */
  const [duplicates, setDuplicates] = useState<DuplicateGroup[]>([]);
  const [watchFolders, setWatchFolders] = useState<WatchFolderRecord[]>([]);
  const [citationFocusPaperId, setCitationFocusPaperId] = useState<string | null>(null);
  const [citationGraph, setCitationGraph] = useState<CitationGraph | null>(null);

  /* PDF */
  const [paperPdfData, setPaperPdfData] = useState<Uint8Array | null>(null);
  const [paperPdfBlobUrl, setPaperPdfBlobUrl] = useState("");
  const paperPdfBlobUrlRef = useRef("");
  const [pdfCompatibilityMode, setPdfCompatibilityMode] = useState<"data" | "blob">("data");
  const [pdfFileVersion, setPdfFileVersion] = useState(0);
  const [isPdfBusy, setIsPdfBusy] = useState(false);
  const pdfLoadRequestIdRef = useRef(0);
  const pdfViewportRef = useRef<HTMLDivElement | null>(null);
  const [pdfPageCount, setPdfPageCount] = useState(0);
  const [pdfPageWidth, setPdfPageWidth] = useState(900);
  const [pdfZoomScale, setPdfZoomScale] = useState(1);
  const [pdfRenderEpoch, setPdfRenderEpoch] = useState(0);
  const [isWindowResizing, setIsWindowResizing] = useState(false);
  const libraryViewRef = useRef<HTMLDivElement | null>(null);
  const isLibraryPaneResizingRef = useRef(false);
  const [isLibraryPaneResizing, setIsLibraryPaneResizing] = useState(false);
  const libraryPaneWidthRef = useRef(380);
  const pendingLibraryPaneWidthRef = useRef<number | null>(null);
  const resizeRafRef = useRef<number | null>(null);
  const syncPdfPageWidthRef = useRef<(() => void) | null>(null);
  const pdfWidthRafRef = useRef<number | null>(null);
  const pendingPdfWidthRef = useRef<number | null>(null);
  const isWindowResizingRef = useRef(false);
  const windowResizeDebounceRef = useRef<NodeJS.Timeout | null>(null);

  /* reading tracking */
  const readingStartTimeRef = useRef(0);
  const readingTimerRef = useRef<NodeJS.Timeout | null>(null);
  const accumulatedTimeRef = useRef(0);

  const selectedPaper = useMemo(
    () => papers.find((p) => p.id === selectedPaperId) ?? null,
    [papers, selectedPaperId]
  );

  const aiSelectedPaper = useMemo(
    () => papers.find((p) => p.id === aiSelectedPaperId) ?? null,
    [papers, aiSelectedPaperId]
  );

  const aiSelectedPapers = useMemo(
    () => sortPapersAlphabetically(papers.filter((paper) => aiSelectedPaperIds.includes(paper.id))),
    [papers, aiSelectedPaperIds]
  );

  const aiContextPapers = useMemo(() => {
    const query = aiPaperSearchQuery.trim().toLowerCase();
    if (!query) {
      return sortPapersAlphabetically(papers);
    }

    return sortPapersAlphabetically(
      papers.filter((paper) => {
        const haystack = [
          paper.title,
          paper.authors.join(" "),
          paper.year ? String(paper.year) : "",
          paper.citationBibtex ?? ""
        ]
          .join(" ")
          .toLowerCase();

        return haystack.includes(query);
      })
    );
  }, [papers, aiPaperSearchQuery]);

  /* Apply theme to document */
  useEffect(() => {
    document.documentElement.setAttribute('data-theme', theme);
    localStorage.setItem('rh-theme', theme);
  }, [theme]);

  /* Save library view mode preference */
  useEffect(() => {
    localStorage.setItem('rh-library-view', libraryViewMode);
  }, [libraryViewMode]);

  const sortedCategories = useMemo(() => sortCategoriesForDisplay(categories), [categories]);
  const sortedNoteFolders = useMemo(() => sortStringsAlphabetically(noteFolders), [noteFolders]);
  const sortedNoteFiles = useMemo(() => sortStringsAlphabetically(noteFiles), [noteFiles]);
  const renderedPdfPageWidth = useMemo(
    () => Math.max(320, Math.round(pdfPageWidth * pdfZoomScale)),
    [pdfPageWidth, pdfZoomScale]
  );
  const pdfZoomPercent = useMemo(() => Math.round(pdfZoomScale * 100), [pdfZoomScale]);
  const canAdjustPdfZoom = Boolean(paperPdfData || paperPdfBlobUrl) && !isPdfBusy;

  const renderedNoteContent = useMemo(
    () =>
      renderNotebookContent(
        noteContent,
        papers,
        allNoteRefs
      ),
    [noteContent, papers, allNoteRefs]
  );

  useEffect(() => {
    localStorage.setItem(AI_SETTINGS_STORAGE_KEY, JSON.stringify(aiSettings));
  }, [aiSettings]);

  useEffect(() => {
    if (papers.length === 0) {
      setAiSelectedPaperId(null);
      setAiSelectedPaperIds([]);
      return;
    }

    const currentPaperStillExists = aiSelectedPaperId
      ? papers.some((paper) => paper.id === aiSelectedPaperId)
      : false;

    if (currentPaperStillExists) {
      return;
    }

    setAiSelectedPaperId(selectedPaperId ?? sortPapersAlphabetically(papers)[0].id);
  }, [papers, aiSelectedPaperId, selectedPaperId]);

  useEffect(() => {
    setAiSelectedPaperIds((current) => {
      const existingIds = current.filter((paperId) => papers.some((paper) => paper.id === paperId));
      if (aiSelectedPaperId && !existingIds.includes(aiSelectedPaperId)) {
        return [aiSelectedPaperId, ...existingIds];
      }
      return existingIds;
    });
  }, [aiSelectedPaperId, papers]);

  const applyLibraryPaneWidth = useCallback((width: number) => {
    const rounded = Math.round(width);
    libraryPaneWidthRef.current = rounded;

    const container = libraryViewRef.current;
    if (container) {
      container.style.setProperty("--library-pane-width", `${rounded}px`);
    }
  }, []);

  const handleSelectFolder = useCallback(
    (folder: string) => {
      if (folder === selectedFolder) {
        return;
      }

      if (noteAutoSaveRef.current) {
        clearTimeout(noteAutoSaveRef.current);
        noteAutoSaveRef.current = null;
      }

      // Immediately clear stale list/content so folders never appear to share notes.
      setNoteFiles([]);
      setSelectedNote("");
      setNoteContent("# Notes\n");
      setSelectedFolder(folder);
    },
    [selectedFolder]
  );

  /* ── Modal helpers ─────────────────────────────────────────────── */

  const showInputModal = useCallback((title: string, defaultValue = ""): Promise<string | null> => {
    return new Promise((resolve) => {
      setInputModalTitle(title);
      setInputModalValue(defaultValue);
      inputModalResolveRef.current = resolve;
      setInputModalOpen(true);
    });
  }, []);

  const showConfirmModal = useCallback((message: string): Promise<boolean> => {
    return new Promise((resolve) => {
      setConfirmModalMessage(message);
      confirmModalResolveRef.current = resolve;
      setConfirmModalOpen(true);
    });
  }, []);

  const handleOpenExternal = useCallback((url: string) => {
    void callResearchAPI("openExternal", url).catch((error) => {
      setStatus(error instanceof Error ? error.message : "Failed to open link");
    });
  }, []);

  const adjustPdfZoom = useCallback((delta: number) => {
    setPdfZoomScale((current) => clampPdfZoomScale(current + delta));
  }, []);

  const resetPdfZoom = useCallback(() => {
    setPdfZoomScale(1);
  }, []);

  const handlePdfViewportWheel = useCallback((event: WheelEvent<HTMLDivElement>) => {
    if (!event.ctrlKey && !event.metaKey) {
      return;
    }

    event.preventDefault();
    adjustPdfZoom(event.deltaY < 0 ? PDF_ZOOM_STEP : -PDF_ZOOM_STEP);
  }, [adjustPdfZoom]);

  /* ── Status auto-clear ─────────────────────────────────────────── */

  useEffect(() => {
    if (!status) return;
    const t = setTimeout(() => setStatus(""), 4000);
    return () => clearTimeout(t);
  }, [status]);

  useEffect(() => {
    applyLibraryPaneWidth(libraryPaneWidthRef.current);
  }, [applyLibraryPaneWidth]);

  const refreshWorkspaceData = useCallback(async () => {
    try {
      const [nextDuplicates, nextSavedSearches, nextWatchFolders] = await Promise.all([
        callResearchAPI("listDuplicateGroups"),
        callResearchAPI("listSavedSearches"),
        callResearchAPI("listWatchFolders")
      ]);

      setDuplicates(nextDuplicates);
      setSavedSearches(nextSavedSearches);
      setWatchFolders(nextWatchFolders);
    } catch (error) {
      setStatus(error instanceof Error ? error.message : "Failed to load workspace data");
    }
  }, []);

  const refreshAllNoteRefs = useCallback(async (folders: string[]) => {
    try {
      const refs = await Promise.all(
        folders.map(async (folder) => {
          const files = await callResearchAPI("listNoteFiles", folder);
          return files.map((fileName) => ({ folder, fileName }));
        })
      );
      setAllNoteRefs(refs.flat());
    } catch (error) {
      setStatus(error instanceof Error ? error.message : "Failed to load notes");
    }
  }, []);

  /* ── Initial load ──────────────────────────────────────────────── */

  useEffect(() => {
    void (async () => {
      try {
        const [loadedPapers, loadedCategories, folders] = await Promise.all([
          callResearchAPI("listPapers"),
          callResearchAPI("listCategories"),
          callResearchAPI("listNoteFolders")
        ]);

        const sortedLoadedPapers = sortPapersAlphabetically(loadedPapers);
        const sortedFolders = sortStringsAlphabetically(folders);

        setPapers(loadedPapers);
        setCategories(loadedCategories);
        setNoteFolders(sortedFolders);
        await refreshAllNoteRefs(folders);
        await refreshWorkspaceData();

        if (sortedLoadedPapers.length > 0) setSelectedPaperId(sortedLoadedPapers[0].id);
        if (loadedCategories.length) setSelectedCategoryId(null); // "All" by default
        if (sortedFolders.length) setSelectedFolder(sortedFolders[0]);
      } catch (error) {
        setStatus(error instanceof Error ? error.message : "Failed to initialize app");
      }
    })();
  }, [refreshAllNoteRefs, refreshWorkspaceData]);

  /* ── Menu events from Electron ─────────────────────────────────── */

  useEffect(() => {
    const cleanups = [
      subscribeResearchMenuEvent("menu:import-pdf", () => void handleBrowseImport(), (error) => {
        setStatus(error.message);
      }),
      subscribeResearchMenuEvent("menu:navigate", (view: unknown) => {
        if (typeof view === "string") setViewMode(view as ViewMode);
      }, (error) => {
        setStatus(error.message);
      }),
      subscribeResearchMenuEvent("papers-updated", () => {
        void (async () => {
          try {
            const next = await callResearchAPI("listPapers");
            setPapers(next);
            const firstSortedPaperId = sortPapersAlphabetically(next)[0]?.id ?? null;
            setSelectedPaperId((current) => current ?? firstSortedPaperId);
            await refreshWorkspaceData();
          } catch (error) {
            setStatus(error instanceof Error ? error.message : "Failed to refresh papers");
          }
        })();
      }, (error) => {
        setStatus(error.message);
      }),
    ];
    return () => cleanups.forEach((fn) => fn());
  }, [refreshWorkspaceData]);

  useEffect(() => {
    void refreshAllNoteRefs(noteFolders);
  }, [noteFolders, refreshAllNoteRefs]);

  /* ── Paper selection → PDF load + tracking ─────────────────────── */

  useEffect(() => {
    if (!selectedPaperId) {
      setPaperPdfData(null);
      setPaperPdfBlobUrl("");
      setPdfCompatibilityMode("data");
      setIsPdfBusy(false);

      if (paperPdfBlobUrlRef.current) {
        URL.revokeObjectURL(paperPdfBlobUrlRef.current);
        paperPdfBlobUrlRef.current = "";
      }

      if (readingTimerRef.current) {
        clearInterval(readingTimerRef.current);
        readingTimerRef.current = null;
      }
      return;
    }

    const paper = selectedPaper;
    if (!paper) return;
    setIsPdfBusy(true);

    // Increment views
    void callResearchAPI("updatePaperProgress", selectedPaperId, {
        views: paper.views + 1,
        lastOpenedAt: new Date().toISOString(),
      })
      .then((updated) => {
        if (!updated) return;
        setPapers((prev) => prev.map((p) => (p.id === updated.id ? updated : p)));
      })
      .catch(() => undefined);

    // Start reading timer
    accumulatedTimeRef.current = paper.timeSpentSeconds;
    readingStartTimeRef.current = Date.now();
    if (readingTimerRef.current) clearInterval(readingTimerRef.current);

    readingTimerRef.current = setInterval(() => {
      const elapsed = Math.floor((Date.now() - readingStartTimeRef.current) / 1000);
      const total = accumulatedTimeRef.current + elapsed;
      if (elapsed > 0 && elapsed % 30 === 0) {
        void callResearchAPI("updatePaperProgress", selectedPaperId, { timeSpentSeconds: total })
          .then((updated) => {
            if (!updated) return;
            setPapers((prev) => prev.map((p) => (p.id === updated.id ? updated : p)));
            accumulatedTimeRef.current = total;
            readingStartTimeRef.current = Date.now();
          })
          .catch(() => undefined);
      }
    }, 1000);

    // Load PDF
    void (async () => {
      const requestId = ++pdfLoadRequestIdRef.current;
      try {
        const pdfBytes = await callResearchAPI("getPaperPdfData", selectedPaperId);
        if (requestId !== pdfLoadRequestIdRef.current) {
          return;
        }

        if (!pdfBytes || pdfBytes.length === 0) {
          setPaperPdfData(null);
          setPaperPdfBlobUrl("");
          setIsPdfBusy(false);
          setStatus("Saved PDF file is missing. Re-import this paper.");
          return;
        }

        const safeBytes = Uint8Array.from(pdfBytes);

        const nextBlobUrl = URL.createObjectURL(new Blob([safeBytes], { type: "application/pdf" }));
        const previousBlobUrl = paperPdfBlobUrlRef.current;
        paperPdfBlobUrlRef.current = nextBlobUrl;

        setPaperPdfData(safeBytes);
        setPaperPdfBlobUrl(nextBlobUrl);
        setPdfCompatibilityMode("data");
        setPdfFileVersion((current) => current + 1);

        if (previousBlobUrl) {
          setTimeout(() => {
            URL.revokeObjectURL(previousBlobUrl);
          }, 1500);
        }
      } catch {
        if (requestId === pdfLoadRequestIdRef.current) {
          setPaperPdfData(null);
          setPaperPdfBlobUrl("");
          setIsPdfBusy(false);
        }
      }
    })();

    return () => {
      if (readingTimerRef.current) {
        clearInterval(readingTimerRef.current);
        readingTimerRef.current = null;
        const elapsed = Math.floor((Date.now() - readingStartTimeRef.current) / 1000);
        void callResearchAPI("updatePaperProgress", selectedPaperId, {
          timeSpentSeconds: accumulatedTimeRef.current + elapsed,
        }).catch(() => undefined);
      }
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [selectedPaperId, selectedPaper?.localPath]);

  useEffect(() => {
    return () => {
      if (paperPdfBlobUrlRef.current) {
        URL.revokeObjectURL(paperPdfBlobUrlRef.current);
        paperPdfBlobUrlRef.current = "";
      }
    };
  }, []);

  useEffect(() => {
    const handleWindowResize = () => {
      if (!isWindowResizingRef.current) {
        isWindowResizingRef.current = true;
        setIsWindowResizing(true);
      }

      if (windowResizeDebounceRef.current) {
        clearTimeout(windowResizeDebounceRef.current);
      }

      windowResizeDebounceRef.current = setTimeout(() => {
        windowResizeDebounceRef.current = null;
        isWindowResizingRef.current = false;
        setIsWindowResizing(false);
        syncPdfPageWidthRef.current?.();
      }, 220);
    };

    window.addEventListener("resize", handleWindowResize);

    return () => {
      window.removeEventListener("resize", handleWindowResize);
      if (windowResizeDebounceRef.current) {
        clearTimeout(windowResizeDebounceRef.current);
        windowResizeDebounceRef.current = null;
      }
    };
  }, []);

  useEffect(() => {
    if (viewMode !== "library") {
      return;
    }

    setPdfPageCount(0);
  }, [viewMode, selectedPaperId]);

  useEffect(() => {
    if (viewMode !== "library") {
      return;
    }

    setPdfRenderEpoch((current) => current + 1);
    const rafId = window.requestAnimationFrame(() => {
      syncPdfPageWidthRef.current?.();
    });

    return () => {
      window.cancelAnimationFrame(rafId);
    };
  }, [viewMode]);

  useEffect(() => {
    if (viewMode !== "library") {
      syncPdfPageWidthRef.current = null;
      return;
    }

    const viewport = pdfViewportRef.current;
    if (!viewport) {
      syncPdfPageWidthRef.current = null;
      return;
    }

    const commitPdfWidth = (nextWidth: number) => {
      setPdfPageWidth((current) => (Math.abs(current - nextWidth) >= 1 ? nextWidth : current));
    };

    const scheduleWidthUpdate = (force = false) => {
      if (isWindowResizingRef.current) {
        return;
      }

      const nextWidth = Math.max(320, Math.floor(viewport.clientWidth - 40));
      if (!force && isLibraryPaneResizingRef.current) {
        return;
      }

      pendingPdfWidthRef.current = nextWidth;

      if (pdfWidthRafRef.current !== null) {
        return;
      }

      pdfWidthRafRef.current = window.requestAnimationFrame(() => {
        pdfWidthRafRef.current = null;

        const pendingWidth = pendingPdfWidthRef.current;
        if (pendingWidth === null) {
          return;
        }

        commitPdfWidth(pendingWidth);
        pendingPdfWidthRef.current = null;
      });
    };

    syncPdfPageWidthRef.current = () => scheduleWidthUpdate(true);
    scheduleWidthUpdate(true);

    const observer = new ResizeObserver(() => scheduleWidthUpdate(false));
    observer.observe(viewport);

    return () => {
      observer.disconnect();

      if (pdfWidthRafRef.current !== null) {
        window.cancelAnimationFrame(pdfWidthRafRef.current);
        pdfWidthRafRef.current = null;
      }

      pendingPdfWidthRef.current = null;
      syncPdfPageWidthRef.current = null;
    };
  }, [paperPdfData, selectedPaperId, viewMode]);

  useEffect(() => {
    if (viewMode !== "library") {
      return;
    }

    const container = libraryViewRef.current;
    if (!container) {
      return;
    }

    let rafId: number | null = null;

    const observer = new ResizeObserver(([entry]) => {
      if (!entry || isLibraryPaneResizingRef.current || isWindowResizingRef.current) {
        return;
      }

      const containerWidth = entry.contentRect.width;
      const minLeftPane = 220;
      const minReaderPane = 280;
      const maxLeftPane = Math.max(minLeftPane, containerWidth - minReaderPane);
      const clampedWidth = Math.min(
        Math.max(libraryPaneWidthRef.current, minLeftPane),
        maxLeftPane
      );

      if (Math.abs(clampedWidth - libraryPaneWidthRef.current) >= 1) {
        applyLibraryPaneWidth(clampedWidth);
      }

      if (rafId !== null) {
        window.cancelAnimationFrame(rafId);
      }

      rafId = window.requestAnimationFrame(() => {
        rafId = null;
        syncPdfPageWidthRef.current?.();
      });
    });

    observer.observe(container);

    return () => {
      observer.disconnect();
      if (rafId !== null) {
        window.cancelAnimationFrame(rafId);
      }
    };
  }, [applyLibraryPaneWidth, viewMode]);

  useEffect(() => {
    const handleMouseMove = (event: MouseEvent) => {
      if (!isLibraryPaneResizingRef.current) {
        return;
      }

      const container = libraryViewRef.current;
      if (!container) {
        return;
      }

      const bounds = container.getBoundingClientRect();
      const minLeftPane = 220;
      const minReaderPane = 280;
      const maxLeftPane = Math.max(minLeftPane, bounds.width - minReaderPane);
      const nextWidth = Math.min(
        Math.max(event.clientX - bounds.left, minLeftPane),
        maxLeftPane
      );

      pendingLibraryPaneWidthRef.current = nextWidth;

      if (resizeRafRef.current !== null) {
        return;
      }

      resizeRafRef.current = window.requestAnimationFrame(() => {
        resizeRafRef.current = null;

        const pendingWidth = pendingLibraryPaneWidthRef.current;
        if (pendingWidth === null) {
          return;
        }

        applyLibraryPaneWidth(pendingWidth);
        pendingLibraryPaneWidthRef.current = null;
      });
    };

    const stopResize = () => {
      if (!isLibraryPaneResizingRef.current) {
        return;
      }

      if (resizeRafRef.current !== null) {
        window.cancelAnimationFrame(resizeRafRef.current);
        resizeRafRef.current = null;
      }

      const pendingWidth = pendingLibraryPaneWidthRef.current;
      if (pendingWidth !== null) {
        applyLibraryPaneWidth(pendingWidth);
        pendingLibraryPaneWidthRef.current = null;
      }

      isLibraryPaneResizingRef.current = false;
      setIsLibraryPaneResizing(false);
      syncPdfPageWidthRef.current?.();
      document.body.style.cursor = "";
      document.body.style.userSelect = "";
    };

    window.addEventListener("mousemove", handleMouseMove);
    window.addEventListener("mouseup", stopResize);

    return () => {
      window.removeEventListener("mousemove", handleMouseMove);
      window.removeEventListener("mouseup", stopResize);

      if (resizeRafRef.current !== null) {
        window.cancelAnimationFrame(resizeRafRef.current);
      }

      document.body.style.cursor = "";
      document.body.style.userSelect = "";
    };
  }, [applyLibraryPaneWidth]);

  /* ── Notebooks: folder → files ─────────────────────────────────── */

  useEffect(() => {
    if (!selectedFolder) {
      setNoteFiles([]);
      setSelectedNote("");
      setNoteFilesLoading(false);
      return;
    }

    let cancelled = false;
    const folderAtStart = selectedFolder;

    setNoteFilesLoading(true);
    setNoteFiles([]);
    setSelectedNote("");
    setNoteContent("# Notes\n");

    void (async () => {
      try {
        const files = await callResearchAPI("listNoteFiles", folderAtStart);
        if (cancelled) return;

        const sortedFiles = sortStringsAlphabetically(files);
        setNoteFiles(sortedFiles);
        setNoteFilesLoading(false);

        if (!sortedFiles.length) {
          setSelectedNote("");
          delete lastSelectedNoteByFolderRef.current[folderAtStart];
          return;
        }

        const preferredNote = lastSelectedNoteByFolderRef.current[folderAtStart];
        if (preferredNote && sortedFiles.includes(preferredNote)) {
          setSelectedNote(preferredNote);
          return;
        }

        setSelectedNote(sortedFiles[0]);
      } catch (error) {
        if (cancelled) return;
        setNoteFilesLoading(false);
        setStatus(error instanceof Error ? error.message : "Failed to load notes");
      }
    })();

    return () => {
      cancelled = true;
    };
  }, [selectedFolder]);

  useEffect(() => {
    if (!selectedFolder || !selectedNote) return;
    lastSelectedNoteByFolderRef.current[selectedFolder] = selectedNote;
  }, [selectedFolder, selectedNote]);

  /* file → content */
  useEffect(() => {
    if (!selectedFolder || !selectedNote) {
      setNoteContent("# Notes\n");
      return;
    }

    let cancelled = false;
    const folderAtStart = selectedFolder;
    const noteAtStart = selectedNote;

    void callResearchAPI("getNoteContent", folderAtStart, noteAtStart)
      .then((content) => {
        if (cancelled) return;
        setNoteContent(content);
      })
      .catch((error) => {
        if (cancelled) return;
        setNoteContent("# Notes\n");
        setStatus(error instanceof Error ? error.message : "Failed to load note");
      });

    return () => {
      cancelled = true;
    };
  }, [selectedFolder, selectedNote]);

  useEffect(() => {
    if (!selectedFolder || !selectedNote) {
      setNoteLinkGraph({ links: [], backlinks: [] });
      return;
    }

    let cancelled = false;

    void callResearchAPI("getNoteLinkGraph", selectedFolder, selectedNote)
      .then((graph) => {
        if (cancelled) return;
        setNoteLinkGraph(graph);
      })
      .catch((error) => {
        if (cancelled) return;
        setNoteLinkGraph({ links: [], backlinks: [] });
        setStatus(error instanceof Error ? error.message : "Failed to load note links");
      });

    return () => {
      cancelled = true;
    };
  }, [selectedFolder, selectedNote, noteContent]);

  /* auto-save note content */
  const handleNoteChange = useCallback(
    (value: string) => {
      setNoteContent(value);
      if (noteAutoSaveRef.current) clearTimeout(noteAutoSaveRef.current);
      noteAutoSaveRef.current = setTimeout(() => {
        if (selectedFolder && selectedNote) {
          void callResearchAPI("saveNoteContent", selectedFolder, selectedNote, value).catch(() => undefined);
        }
      }, 1500);
    },
    [selectedFolder, selectedNote]
  );

  /* ── Derived ───────────────────────────────────────────────────── */

  const filteredPapers = useMemo(() => {
    if (!selectedCategoryId) {
      return sortPapersAlphabetically(papers);
    }

    return sortPapersAlphabetically(papers.filter((paper) => paper.categoryId === selectedCategoryId));
  }, [papers, selectedCategoryId]);

  /* ── Paper actions ─────────────────────────────────────────────── */

  const refreshPapers = async () => {
    const next = await callResearchAPI("listPapers");
    setPapers(next);
    if (!selectedPaperId && next.length) {
      setSelectedPaperId(sortPapersAlphabetically(next)[0].id);
    }
    await refreshWorkspaceData();
  };

  const openPaperModal = (paper: PaperRecord, mode: PaperModalMode = "edit") => {
    setPaperModalMode(mode);
    setEditingPaperId(paper.id);
    setPaperFormCategoryId(paper.categoryId || "uncategorized");
    setPaperFormTitle(paper.title);
    setPaperFormYear(paper.year ? String(paper.year) : "");
    setPaperFormAuthors(paper.authors.join("\n"));
    setPaperFormAbstract(paper.abstract ?? paper.summary ?? "");
    setPaperFormLink(paper.link ?? "");
    setPaperFormDoi(paper.doi ?? "");
    setPaperFormIsbn(paper.isbn ?? "");
    setPaperFormPublisher(paper.publisher ?? "");
    setPaperFormCatalogue(paper.catalogue ?? "");
    setPaperFormIssue(paper.issue ?? "");
    setPaperFormPages(paper.pages ?? "");
    setPaperFormSeries(paper.series ?? "");
    setPaperFormCitationBibtex(paper.citationBibtex ?? "");
    setPaperModalOpen(true);
  };

  const closePaperModal = (saved = false) => {
    setPaperModalOpen(false);
    setPaperModalMode("edit");
    setEditingPaperId(null);
    setPaperFormCategoryId("uncategorized");
    setPaperFormTitle("");
    setPaperFormYear("");
    setPaperFormAuthors("");
    setPaperFormAbstract("");
    setPaperFormLink("");
    setPaperFormDoi("");
    setPaperFormIsbn("");
    setPaperFormPublisher("");
    setPaperFormCatalogue("");
    setPaperFormIssue("");
    setPaperFormPages("");
    setPaperFormSeries("");
    setPaperFormCitationBibtex("");

    if (paperModalResolveRef.current) {
      paperModalResolveRef.current(saved);
      paperModalResolveRef.current = null;
    }
  };

  const promptMetadataAfterImport = (paper: PaperRecord): Promise<boolean> => {
    return new Promise((resolve) => {
      paperModalResolveRef.current = resolve;
      openPaperModal(paper, "import");
    });
  };

  const importFiles = async (paths: string[]) => {
    const pdfPaths = Array.from(new Set(paths)).filter((v) => v.toLowerCase().endsWith(".pdf"));
    if (!pdfPaths.length) {
      setStatus("Only PDF files supported");
      return;
    }
    setBusy(true);
    setStatus("Importing...");
    let ok = 0;
    for (const filePath of pdfPaths) {
      try {
        const imported = await callResearchAPI("importPdf", filePath);
        setSelectedPaperId(imported.id);
        ok++;
        await refreshPapers();

        setBusy(false);
        await promptMetadataAfterImport(imported);

        if (ok < pdfPaths.length) {
          setBusy(true);
          setStatus(`Importing... (${ok}/${pdfPaths.length})`);
        }
      } catch (error) {
        setStatus(error instanceof Error ? error.message : "Import failed");
      }
    }
    await refreshPapers();
    setStatus(ok > 0 ? `Imported ${ok} paper${ok > 1 ? "s" : ""}` : "Import failed");
    setBusy(false);
    if (ok > 0) setViewMode("library");
  };

  const handleDrop: React.DragEventHandler = (e) => {
    e.preventDefault();
    setDragActive(false);

    const fromFiles = Array.from(e.dataTransfer.files)
      .map((f) => (f as File & { path?: string }).path)
      .filter((p): p is string => Boolean(p));

    const uriPayload = e.dataTransfer.getData("text/uri-list");
    const fromUriList = uriPayload
      .split(/\r?\n/)
      .map((line) => line.trim())
      .filter((line) => line.startsWith("file://"))
      .map((uri) => decodeURI(uri.replace(/^file:\/\//, "")));

    void importFiles([...fromFiles, ...fromUriList]);
  };

  const handleBrowseImport = async () => {
    const files = await callResearchAPI("pickPdfs");
    if (files.length) await importFiles(files);
  };

  const openIdentifierImportModal = () => {
    setIdentifierImportValue("");
    setIdentifierImportModalOpen(true);
  };

  const closeIdentifierImportModal = () => {
    if (busy) {
      return;
    }

    setIdentifierImportModalOpen(false);
    setIdentifierImportValue("");
  };

  const handleLibraryPaneResizeStart = () => {
    pendingLibraryPaneWidthRef.current = null;
    isLibraryPaneResizingRef.current = true;
    setIsLibraryPaneResizing(true);
    document.body.style.cursor = "col-resize";
    document.body.style.userSelect = "none";
  };

  const handleDeletePaper = async (paperId: string) => {
    try {
      await callResearchAPI("deletePaper", paperId);
      if (selectedPaperId === paperId) setSelectedPaperId(null);
      await refreshPapers();
      setStatus("Paper deleted");
    } catch (error) {
      setStatus(error instanceof Error ? error.message : "Delete failed");
    }
  };

  const savePaperEdits = async () => {
    if (!editingPaperId) {
      return;
    }

    const title = paperFormTitle.trim();
    if (!title) {
      setStatus("Paper title cannot be empty.");
      return;
    }

    const year = parseYearInput(paperFormYear);
    if (Number.isNaN(year)) {
      setStatus("Please enter a valid year between 1900 and next year.");
      return;
    }

    const authors = parseAuthorsInput(paperFormAuthors);
    const abstract = paperFormAbstract.trim();

    const patch: PaperPatch = {
      title,
      year,
      authors,
      abstract: abstract || undefined,
      summary: abstract || undefined,
      link: paperFormLink.trim() || undefined,
      doi: paperFormDoi.trim() || undefined,
      isbn: paperFormIsbn.trim() || undefined,
      publisher: paperFormPublisher.trim() || undefined,
      catalogue: paperFormCatalogue.trim() || undefined,
      issue: paperFormIssue.trim() || undefined,
      pages: paperFormPages.trim() || undefined,
      series: paperFormSeries.trim() || undefined,
      citationBibtex: paperFormCitationBibtex.trim() || undefined,
    };

    const currentPaper = papers.find((paper) => paper.id === editingPaperId);

    try {
      setBusy(true);

      let updated = await callResearchAPI("updatePaper", editingPaperId, patch);

      if (currentPaper && currentPaper.categoryId !== paperFormCategoryId) {
        updated = await callResearchAPI("movePaperToCategory", editingPaperId, paperFormCategoryId);
      }

      setPapers((prev) => prev.map((paper) => (paper.id === updated.id ? updated : paper)));
      await refreshPapers();
      closePaperModal(true);
      setStatus("Paper details updated.");
    } catch (error) {
      setStatus(error instanceof Error ? error.message : "Failed to update paper.");
    } finally {
      setBusy(false);
    }
  };

  /* ── Category actions ──────────────────────────────────────────── */

  const openCategoryModal = (categoryId?: string) => {
    if (categoryId) {
      const cat = categories.find((c) => c.id === categoryId);
      if (cat) {
        setEditingCategoryId(categoryId);
        setCategoryName(cat.name);
        setCategoryColor(normalizeCategoryColor(cat.color));
      }
    } else {
      setEditingCategoryId(null);
      setCategoryName("");
      setCategoryColor(CATEGORY_COLOR_PALETTE[categories.length % CATEGORY_COLOR_PALETTE.length]);
    }
    setCategoryModalOpen(true);
  };

  const saveCategory = async () => {
    try {
      const selectedColor = normalizeCategoryColor(categoryColor);
      const updated = editingCategoryId
        ? await callResearchAPI("updateCategory", editingCategoryId, categoryName, selectedColor)
        : await callResearchAPI("createCategory", categoryName, selectedColor);
      setCategories(updated);
      setCategoryModalOpen(false);
      setStatus(editingCategoryId ? "Category updated" : "Category created");
    } catch (error) {
      setStatus(error instanceof Error ? error.message : "Failed");
    }
  };

  const handleDeleteCategory = async (categoryId: string) => {
    const ok = await showConfirmModal("Delete this category? Papers will move to Uncategorized.");
    if (!ok) return;
    try {
      const updated = await callResearchAPI("deleteCategory", categoryId);
      setCategories(updated);
      if (selectedCategoryId === categoryId) setSelectedCategoryId(null);
      await refreshPapers();
      setStatus("Category deleted");
    } catch (error) {
      setStatus(error instanceof Error ? error.message : "Failed");
    }
  };

  const handleCategoryDrop = async (categoryId: string) => {
    if (!draggedPaperId) return;
    try {
      await callResearchAPI("movePaperToCategory", draggedPaperId, categoryId);
      await refreshPapers();
      setStatus("Paper moved");
    } catch (error) {
      setStatus(error instanceof Error ? error.message : "Failed to move paper");
    } finally {
      setDraggedPaperId(null);
    }
  };

  /* ── Notebook actions ──────────────────────────────────────────── */

  const handleCreateFolder = async () => {
    const name = await showInputModal("New folder name");
    if (!name) return;
    const folders = sortStringsAlphabetically(await callResearchAPI("createNoteFolder", name));
    setNoteFolders(folders);
    setSelectedFolder(name);
  };

  const handleRenameFolder = async (oldName: string) => {
    const newName = await showInputModal("Rename folder", oldName);
    if (!newName || newName === oldName) return;
    const folders = sortStringsAlphabetically(await callResearchAPI("renameNoteFolder", oldName, newName));
    setNoteFolders(folders);

    const oldSelectedNote = lastSelectedNoteByFolderRef.current[oldName];
    if (oldSelectedNote) {
      lastSelectedNoteByFolderRef.current[newName] = oldSelectedNote;
      delete lastSelectedNoteByFolderRef.current[oldName];
    }

    if (selectedFolder === oldName) setSelectedFolder(newName);
  };

  const handleDeleteFolder = async (name: string) => {
    const ok = await showConfirmModal(`Delete folder "${name}" and all its notes?`);
    if (!ok) return;
    const folders = sortStringsAlphabetically(await callResearchAPI("deleteNoteFolder", name));
    setNoteFolders(folders);
    delete lastSelectedNoteByFolderRef.current[name];
    if (selectedFolder === name) setSelectedFolder(folders[0] || "");
    setStatus("Folder deleted");
  };

  const handleCreateNote = async () => {
    if (!selectedFolder) return;
    const title = await showInputModal("New note title");
    if (!title) return;
    const files = sortStringsAlphabetically(await callResearchAPI("createNoteFile", selectedFolder, title));
    setNoteFiles(files);
    const newFile = files.find((f) => f.startsWith(title));
    if (newFile) {
      lastSelectedNoteByFolderRef.current[selectedFolder] = newFile;
      setSelectedNote(newFile);
    }
  };

  const handleRenameNote = async (oldName: string) => {
    const newName = await showInputModal("Rename note", oldName.replace(".md", ""));
    if (!newName) return;
    const files = sortStringsAlphabetically(await callResearchAPI("renameNoteFile", selectedFolder, oldName, newName));
    setNoteFiles(files);
    const renamed = files.find((f) => f.startsWith(newName));
    if (renamed) {
      lastSelectedNoteByFolderRef.current[selectedFolder] = renamed;
      setSelectedNote(renamed);
    }
  };

  const handleDeleteNote = async (fileName: string) => {
    const ok = await showConfirmModal(`Delete "${fileName}"?`);
    if (!ok) return;
    const files = sortStringsAlphabetically(await callResearchAPI("deleteNoteFile", selectedFolder, fileName));
    setNoteFiles(files);

    if (selectedNote === fileName) {
      const fallback = files[0] || "";
      if (fallback) {
        lastSelectedNoteByFolderRef.current[selectedFolder] = fallback;
      } else {
        delete lastSelectedNoteByFolderRef.current[selectedFolder];
      }
      setSelectedNote(fallback);
    }

    setStatus("Note deleted");
  };

  /* ── Search ────────────────────────────────────────────────────── */

  const executeSearch = useCallback(async (
    mode: SearchMode,
    rawQuery: string,
    options?: {
      savedSearchId?: string;
      openSearchView?: boolean;
    }
  ) => {
    const query = rawQuery.trim();
    if (!query) {
      return;
    }

    setBusy(true);
    if (options?.openSearchView ?? true) {
      setViewMode("search");
    }
    setSearchMode(mode);
    if (mode === "discovery") {
      setDiscoveryTopic(query);
    } else {
      setSearchQuery(query);
    }

    setStatus(mode === "discovery" ? "Loading discovery feed..." : "Searching...");

    try {
      if (mode === "library") {
        const results = await callResearchAPI("searchLibrary", query, "fulltext");
        setLibrarySearchResults(results);
        setSearchResults([]);
        setDiscoveryResults([]);
        setStatus(results.length ? `Found ${results.length} library results` : "No library matches");
      } else if (mode === "semantic") {
        const results = await callResearchAPI("searchLibrary", query, "semantic");
        setLibrarySearchResults(results);
        setSearchResults([]);
        setDiscoveryResults([]);
        setStatus(results.length ? `Found ${results.length} semantic matches` : "No semantic matches");
      } else if (mode === "scholarly") {
        const results = await callResearchAPI("searchScholarly", query);
        setSearchResults(results);
        setLibrarySearchResults([]);
        setDiscoveryResults([]);
        setStatus(results.length ? `Found ${results.length} results` : "No results found");
      } else {
        const items = await callResearchAPI("discoveryFeed", query);
        setDiscoveryResults(items);
        setLibrarySearchResults([]);
        setSearchResults([]);
        setStatus(items.length ? `Found ${items.length} discovery results` : "No discovery results");
      }

      if (options?.savedSearchId) {
        try {
          const refreshedSavedSearches = await callResearchAPI("refreshSavedSearch", options.savedSearchId);
          setSavedSearches(refreshedSavedSearches);
        } catch (refreshError) {
          setStatus(refreshError instanceof Error ? refreshError.message : "Failed to refresh saved search");
        }
      }
    } catch (error) {
      setStatus(error instanceof Error ? error.message : "Search failed");
    } finally {
      setBusy(false);
    }
  }, []);

  const runSearch = async () => {
    const query = searchMode === "discovery"
      ? discoveryTopic.trim() || searchQuery.trim()
      : searchQuery.trim();
    await executeSearch(searchMode, query);
  };

  const handleSaveCurrentSearch = async () => {
    const activeQuery = searchMode === "discovery" ? discoveryTopic.trim() || searchQuery.trim() : searchQuery.trim();
    if (!activeQuery) {
      setStatus("Enter a query first.");
      return;
    }

    const name = await showInputModal("Save search as", activeQuery);
    if (!name) {
      return;
    }

    try {
      const next = await callResearchAPI("createSavedSearch", name, activeQuery, searchMode);
      setSavedSearches(next);
      setStatus("Saved search created");
    } catch (error) {
      setStatus(error instanceof Error ? error.message : "Failed to save search");
    }
  };

  const handleRefreshSavedSearch = async (savedSearchId: string) => {
    const savedSearch = savedSearches.find((entry) => entry.id === savedSearchId);
    if (!savedSearch) {
      setStatus("Saved search not found");
      return;
    }

    await executeSearch(savedSearch.mode, savedSearch.query, {
      savedSearchId,
      openSearchView: true
    });
  };

  const handleDeleteSavedSearch = async (savedSearchId: string) => {
    try {
      const next = await callResearchAPI("deleteSavedSearch", savedSearchId);
      setSavedSearches(next);
      setStatus("Saved search deleted");
    } catch (error) {
      setStatus(error instanceof Error ? error.message : "Failed to delete saved search");
    }
  };

  const openPaperFromResult = (paperId: string) => {
    setSelectedPaperId(paperId);
    setCitationFocusPaperId(paperId);
    setViewMode("library");
  };

  const openNoteFromResult = (folder: string, fileName: string) => {
    lastSelectedNoteByFolderRef.current[folder] = fileName;
    setSelectedFolder(folder);
    setSelectedNote(fileName);
    setViewMode("notebooks");
  };

  const handleMergeDuplicateGroup = async (canonicalPaperId: string, duplicatePaperIds: string[]) => {
    try {
      await callResearchAPI("mergeDuplicateGroup", canonicalPaperId, duplicatePaperIds);
      await refreshPapers();
      if (selectedPaperId && duplicatePaperIds.includes(selectedPaperId)) {
        setSelectedPaperId(canonicalPaperId);
      }
      setStatus("Duplicate papers merged");
    } catch (error) {
      setStatus(error instanceof Error ? error.message : "Failed to merge duplicates");
    }
  };

  const handleAddWatchFolder = async () => {
    const folderPath = await callResearchAPI("pickFolder");
    if (!folderPath) return;
    try {
      const next = await callResearchAPI("addWatchFolder", folderPath);
      setWatchFolders(next);
      await refreshPapers();
      setStatus("Watch folder added");
    } catch (error) {
      setStatus(error instanceof Error ? error.message : "Failed to add watch folder");
    }
  };

  const handleRemoveWatchFolder = async (watchFolderId: string) => {
    try {
      const next = await callResearchAPI("removeWatchFolder", watchFolderId);
      setWatchFolders(next);
      setStatus("Watch folder removed");
    } catch (error) {
      setStatus(error instanceof Error ? error.message : "Failed to remove watch folder");
    }
  };

  const handleImportIdentifier = async (value: string) => {
    const trimmed = value.trim();
    if (!trimmed) {
      setStatus("Enter an arXiv link, DOI, or PDF URL.");
      return false;
    }

    try {
      setBusy(true);
      const imported = await callResearchAPI("importIdentifier", trimmed);
      await refreshPapers();
      setSelectedPaperId(imported.id);
      setViewMode("library");
      setStatus("Imported paper from identifier");
      return true;
    } catch (error) {
      setStatus(error instanceof Error ? error.message : "Failed to import identifier");
      return false;
    } finally {
      setBusy(false);
    }
  };

  const submitIdentifierImportModal = async () => {
    const imported = await handleImportIdentifier(identifierImportValue);
    if (!imported) {
      return;
    }

    setIdentifierImportModalOpen(false);
    setIdentifierImportValue("");
  };

  const handleCreateBackup = async (passphrase?: string) => {
    try {
      const filePath = await callResearchAPI("createBackup", passphrase);
      setStatus(filePath ? `Backup created at ${filePath}` : "Backup cancelled");
    } catch (error) {
      setStatus(error instanceof Error ? error.message : "Failed to create backup");
    }
  };

  const handleRestoreBackup = async (passphrase?: string) => {
    const ok = await showConfirmModal("Restore a backup and replace current local data?");
    if (!ok) return;
    try {
      const restored = await callResearchAPI("restoreBackup", passphrase);
      if (!restored) {
        setStatus("Restore cancelled");
        return;
      }

      const [loadedPapers, loadedCategories, folders] = await Promise.all([
        callResearchAPI("listPapers"),
        callResearchAPI("listCategories"),
        callResearchAPI("listNoteFolders")
      ]);

      setPapers(loadedPapers);
      setCategories(loadedCategories);
      setNoteFolders(folders);
      await refreshAllNoteRefs(folders);
      await refreshWorkspaceData();
      setSelectedPaperId(loadedPapers[0]?.id ?? null);
      setSelectedFolder(folders[0] ?? "");
      setStatus("Backup restored");
    } catch (error) {
      setStatus(error instanceof Error ? error.message : "Failed to restore backup");
    }
  };

  const handleCopyCitation = async (paperId: string, format: "bibtex" | "ris") => {
    try {
      const content = await callResearchAPI("exportCitations", [paperId], format);
      await callResearchAPI("copyText", content);
      setStatus(`${format.toUpperCase()} copied`);
    } catch (error) {
      setStatus(error instanceof Error ? error.message : "Failed to copy citation");
    }
  };

  const handleSaveCitationFile = async (paperId: string, format: "bibtex" | "ris") => {
    try {
      const savedPath = await callResearchAPI("saveCitationsToFile", [paperId], format);
      setStatus(savedPath ? `Saved citations to ${savedPath}` : "Save cancelled");
    } catch (error) {
      setStatus(error instanceof Error ? error.message : "Failed to save citations");
    }
  };

  const refreshCitationGraph = async (paperId = citationFocusPaperId) => {
    if (!paperId) {
      setCitationGraph(null);
      return;
    }

    try {
      const graph = await callResearchAPI("getCitationGraph", paperId);
      setCitationGraph(graph);
    } catch (error) {
      setStatus(error instanceof Error ? error.message : "Failed to load citation graph");
    }
  };

  const handleSelectCitationFocus = (paperId: string) => {
    setCitationFocusPaperId(paperId);
    void refreshCitationGraph(paperId);
  };

  useEffect(() => {
    if (viewMode === "explorer" && !citationFocusPaperId && selectedPaperId) {
      handleSelectCitationFocus(selectedPaperId);
    }
  }, [viewMode, citationFocusPaperId, selectedPaperId]);

  const handleAIProviderChange = (provider: AIProvider) => {
    setAiSettings((current) => {
      return {
        ...current,
        provider
      };
    });
  };

  const handleAIModelChange = (model: string) => {
    setAiSettings((current) => ({
      ...current,
      models: {
        ...current.models,
        [current.provider]: model
      }
    }));
  };

  const handleAIKeyChange = (provider: AIProvider, value: string) => {
    setAiSettings((current) => ({
      ...current,
      keys: {
        ...current.keys,
        [provider]: value
      }
    }));
  };

  /* ── AI ────────────────────────────────────────────────────────── */

  const runAI = async () => {
    const selectedIds = aiSelectedPaperIds.length > 0
      ? aiSelectedPaperIds
      : aiSelectedPaper ? [aiSelectedPaper.id] : [];
    if (!aiQuestion.trim() || selectedIds.length === 0) return;

    const apiKey = aiSettings.keys[aiSettings.provider].trim();
    if (!apiKey) {
      setStatus(`Missing ${AI_PROVIDER_OPTIONS.find((option) => option.id === aiSettings.provider)?.label || aiSettings.provider} API key. Open Settings.`);
      setAiSettingsModalOpen(true);
      return;
    }

    setBusy(true);

    try {
      const selectedModel = getSelectedAIModel(aiSettings);
      const answer = selectedIds.length > 1
        ? await callResearchAPI(
            "askAIMulti",
            selectedIds,
            aiQuestion,
            {
              provider: aiSettings.provider,
              model: selectedModel,
              apiKey
            }
          )
        : await callResearchAPI(
            "askAI",
            selectedIds[0],
            aiQuestion,
            {
              provider: aiSettings.provider,
              model: selectedModel,
              apiKey
            }
          );
      setAiAnswer(answer);
      setAiHistory((prev) => [answer, ...prev].slice(0, 20));
    } catch (error) {
      setStatus(error instanceof Error ? error.message : "AI request failed");
    } finally {
      setBusy(false);
    }
  };

  /* ── Render ────────────────────────────────────────────────────── */

  return (
    <div
      className="app-container"
      onDragOver={(e) => {
        e.preventDefault();
        setDragActive(true);
      }}
      onDragLeave={() => setDragActive(false)}
      onDrop={handleDrop}
    >
      {/* ── SIDEBAR ───────────────────────────────────────────────── */}
      <aside className="app-sidebar">
        <div className="sidebar-header">
          <div className="logo-and-theme">
            <h1 className="app-logo">ResearchHub</h1>
            <button
              className="theme-toggle"
              onClick={() => setTheme(theme === 'light' ? 'dark' : 'light')}
              title={`Switch to ${theme === 'light' ? 'dark' : 'light'} mode`}
              aria-label="Toggle theme"
            >
              {theme === 'light' ? '🌙' : '☀️'}
            </button>
          </div>
          <div className="sidebar-import-actions">
            <button
              className="btn-primary btn-import"
              onClick={() => void handleBrowseImport()}
              disabled={busy}
            >
              + Import PDF
            </button>
	            <button
	              className="btn-primary btn-import"
	              onClick={openIdentifierImportModal}
	              disabled={busy}
	            >
	              Import from arXiv
            </button>
          </div>
        </div>

        {status && <div className="status-banner">{status}</div>}

        {/* Categories */}
        <div className="sidebar-section">
          <div className="section-header">
            <span>Categories</span>
            <button className="btn-icon" onClick={() => openCategoryModal()} title="New Category">+</button>
          </div>
          <div className="category-list">
            <div
              className={`category-item ${selectedCategoryId === null ? "active" : ""}`}
              onClick={() => setSelectedCategoryId(null)}
            >
              <div className="category-dot" style={{ backgroundColor: "#6366f1" }} />
              <span className="category-name">All Papers</span>
              <span className="category-count">{papers.length}</span>
            </div>
            {sortedCategories.map((cat) => (
              <div
                key={cat.id}
                className={`category-item ${selectedCategoryId === cat.id ? "active" : ""}`}
                onClick={() => setSelectedCategoryId(cat.id)}
                onDragOver={(e) => {
                  e.preventDefault();
                  e.currentTarget.classList.add("drag-over");
                }}
                onDragLeave={(e) => e.currentTarget.classList.remove("drag-over")}
                onDrop={(e) => {
                  e.preventDefault();
                  e.currentTarget.classList.remove("drag-over");
                  void handleCategoryDrop(cat.id);
                }}
              >
                <div className="category-dot" style={{ backgroundColor: cat.color }} />
                <span className="category-name">{cat.name}</span>
                <span className="category-count">
                  {papers.filter((p) => p.categoryId === cat.id).length}
                </span>
                {cat.id !== "uncategorized" && (
                  <div className="category-actions">
                    <button
                      className="btn-icon-tiny"
                      onClick={(e) => {
                        e.stopPropagation();
                        openCategoryModal(cat.id);
                      }}
                    >
                      ✎
                    </button>
                    <button
                      className="btn-icon-tiny"
                      onClick={(e) => {
                        e.stopPropagation();
                        void handleDeleteCategory(cat.id);
                      }}
                    >
                      ×
                    </button>
                  </div>
                )}
              </div>
            ))}
          </div>
        </div>

        {/* Navigation */}
        <nav className="sidebar-nav">
          {(
            [
              ["library", "Library"],
              ["notebooks", "Notebooks"],
              ["search", "Search"],
              ["explorer", "Explorer"],
              ["ai", "AI Assistant"],
            ] as [ViewMode, string][]
          ).map(([mode, label]) => (
            <button
              key={mode}
              className={`nav-item ${viewMode === mode ? "active" : ""}`}
              onClick={() => setViewMode(mode)}
            >
              {label}
            </button>
          ))}
        </nav>

        <div className="sidebar-footer">
          <button
            className="btn-secondary btn-settings"
            onClick={() => setAiSettingsModalOpen(true)}
            title="AI Settings"
          >
            ⚙ Settings
          </button>
        </div>

        {dragActive && <div className="drop-overlay">Drop PDF to import</div>}
      </aside>

      {/* ── MAIN CONTENT ──────────────────────────────────────────── */}
      <main className="app-main">
        {/* ── LIBRARY ─────────────────────────────────────────────── */}
        {viewMode === "library" && (
          <div className={`library-view ${isLibraryPaneResizing ? "resizing" : ""}`} ref={libraryViewRef}>
            <div className={`library-grid ${libraryViewMode === 'grid' ? 'is-grid-mode' : 'is-list-mode'}`}>
              <div className="library-grid-header">
                <div className="header-left">
                  <h2>{selectedCategoryId ? categories.find((c) => c.id === selectedCategoryId)?.name || "Papers" : "All Papers"}</h2>
                  <span className="paper-count">{filteredPapers.length} papers</span>
                </div>
                <div className="view-toggle">
                  <button
                    className={`view-toggle-btn ${libraryViewMode === 'list' ? 'active' : ''}`}
                    onClick={() => setLibraryViewMode('list')}
                    title="List view"
                    aria-label="List view"
                  >
                    ☰
                  </button>
                  <button
                    className={`view-toggle-btn ${libraryViewMode === 'grid' ? 'active' : ''}`}
                    onClick={() => setLibraryViewMode('grid')}
                    title="Grid view"
                    aria-label="Grid view"
                  >
                    ⊞
                  </button>
                </div>
              </div>

              {filteredPapers.length === 0 && (
                <div className="empty-state-inline">
                  <p>No papers yet. Import a PDF to get started.</p>
                </div>
              )}

              {filteredPapers.map((paper) => (
                <div
                  key={paper.id}
                  className={`paper-card ${paper.id === selectedPaperId ? "selected" : ""}`}
                  draggable
                  onDragStart={() => setDraggedPaperId(paper.id)}
                  onDragEnd={() => setDraggedPaperId(null)}
                  onClick={() => setSelectedPaperId(paper.id)}
                >
                  <div className="paper-card-body">
                    <h3>{paper.title}</h3>
                    <p className="paper-meta">{formatPaperSubtitle(paper)}</p>
                    <div className="paper-stats">
                      <span>{paper.views} views</span>
                      <span>{formatReadingTime(paper.timeSpentSeconds)} read</span>
                      <span>{formatDate(paper.importedAt)}</span>
                    </div>
                    {paper.readingProgress > 0 && (
                      <div className="progress-bar">
                        <div
                          className="progress-fill"
                          style={{ width: `${paper.readingProgress}%` }}
                        />
                      </div>
                    )}
	                  </div>
	                  <div className="paper-card-actions">
	                    <div className="paper-card-action-row">
	                      <button
	                        className="btn-paper-action"
	                        onClick={(e) => {
	                          e.stopPropagation();
	                          openPaperModal(paper);
	                        }}
	                        title="Edit paper"
	                      >
	                        ✎
	                      </button>
	                      <button
	                        className="btn-paper-action btn-paper-delete"
	                        onClick={(e) => {
	                          e.stopPropagation();
	                          void handleDeletePaper(paper.id);
	                        }}
	                        title="Delete paper"
	                      >
	                        ×
	                      </button>
	                    </div>
	                    <div className="paper-card-action-row">
	                      <button
	                        className="btn-paper-action btn-paper-action-pill"
	                        onClick={(e) => {
	                          e.stopPropagation();
	                          void handleCopyCitation(paper.id, "bibtex");
	                        }}
	                        title="Copy BibTeX citation"
	                      >
	                        Bib
	                      </button>
	                      <button
	                        className="btn-paper-action btn-paper-action-pill"
	                        onClick={(e) => {
	                          e.stopPropagation();
	                          void handleSaveCitationFile(paper.id, "ris");
	                        }}
	                        title="Save RIS citation"
	                      >
	                        RIS
	                      </button>
	                    </div>
	                  </div>
	                </div>
	              ))}
            </div>

            <div
              className={`library-resizer ${isLibraryPaneResizing ? "active" : ""}`}
              onMouseDown={handleLibraryPaneResizeStart}
              role="separator"
              aria-orientation="vertical"
              aria-label="Resize PDF column"
            />

            <div className="library-reader-pane">
              {selectedPaper && (paperPdfData || paperPdfBlobUrl || isPdfBusy || selectedPaper.externalUrl || selectedPaper.link) ? (
                <div className="pdf-viewer">
                  <div className="pdf-toolbar">
                    <div className="pdf-page-indicator">
                      {isPdfBusy
                        ? "Loading PDF..."
                        : pdfPageCount > 0
                          ? `${pdfPageCount} pages · Scroll to read`
                          : selectedPaper.localPath
                            ? "Loading pages..."
                            : "Metadata-only import"}
                    </div>
                    <div className="pdf-toolbar-controls">
                      <button
                        type="button"
                        className="pdf-toolbar-button"
                        onClick={() => adjustPdfZoom(-PDF_ZOOM_STEP)}
                        disabled={!canAdjustPdfZoom || pdfZoomScale <= PDF_ZOOM_MIN}
                        aria-label="Zoom out PDF"
                      >
                        -
                      </button>
                      <span className="pdf-zoom-label">{pdfZoomPercent}%</span>
                      <button
                        type="button"
                        className="pdf-toolbar-button"
                        onClick={() => adjustPdfZoom(PDF_ZOOM_STEP)}
                        disabled={!canAdjustPdfZoom || pdfZoomScale >= PDF_ZOOM_MAX}
                        aria-label="Zoom in PDF"
                      >
                        +
                      </button>
                      <button
                        type="button"
                        className="pdf-toolbar-button"
                        onClick={resetPdfZoom}
                        disabled={!canAdjustPdfZoom || pdfZoomScale === 1}
                      >
                        Fit
                      </button>
                    </div>
                  </div>

                  <div className="pdf-reader-body">
                    {(paperPdfData || paperPdfBlobUrl || isPdfBusy) ? (
                    <div
                      className="pdf-canvas-shell"
                      ref={pdfViewportRef}
                      onWheel={handlePdfViewportWheel}
                    >
                      <div className={`pdf-document-layer ${isPdfBusy ? "busy" : ""}`}>
                        {(paperPdfData || paperPdfBlobUrl) ? (
                          <Document
                            key={`pdf-document-${pdfRenderEpoch}-${pdfFileVersion}-${pdfCompatibilityMode}`}
                            file={
                              pdfCompatibilityMode === "blob"
                                ? paperPdfBlobUrl
                                : { data: paperPdfData ?? new Uint8Array() }
                            }
                            options={PDF_RENDER_OPTIONS}
                            loading={
                              <div className="loader-center">
                                <Spinner size="large" />
                              </div>
                            }
                            onLoadSuccess={({ numPages }: { numPages: number }) => {
                              setPdfPageCount(numPages);
                              setIsPdfBusy(false);
                            }}
                            onLoadError={(error: Error) => {
                              if (pdfCompatibilityMode === "data" && paperPdfBlobUrl) {
                                setPdfCompatibilityMode("blob");
                                setPdfFileVersion((current) => current + 1);
                                return;
                              }

                              setIsPdfBusy(false);

                              if (error.message.includes("Unexpected server response (0)")) {
                                return;
                              }
                              setStatus(`Failed to render PDF: ${error.message}`);
                            }}
                            error={<p className="text-muted">Failed to render PDF document.</p>}
                          >
                            {isWindowResizing ? (
                              <div className="pdf-resize-placeholder">
                                <Spinner size="large" />
                                <p className="text-muted">Resizing window...</p>
                              </div>
                            ) : (
                              Array.from({ length: pdfPageCount }, (_unused, index) => (
                                <Page
                                  key={`pdf-page-${index + 1}`}
                                  pageNumber={index + 1}
                                  width={renderedPdfPageWidth}
                                  loading={
                                    <div className="loader-center">
                                      <Spinner size="large" />
                                    </div>
                                  }
                                />
                              ))
                            )}
                          </Document>
                        ) : (
                          <div className="loader-center">
                            <Spinner size="large" />
                          </div>
                        )}
                      </div>

                      {isPdfBusy && (
                        <div className="pdf-loading-overlay">
                          <Spinner size="large" />
                          <p className="text-muted">Opening selected article...</p>
                        </div>
                      )}
                    </div>
                    ) : (
                      <div className="metadata-reader-card">
                        <h3>{selectedPaper.title}</h3>
                        <p className="text-muted">{formatPaperSubtitle(selectedPaper)}</p>
                        {selectedPaper.abstract && <p className="result-abstract">{selectedPaper.abstract}</p>}
                        <div className="workspace-actions">
                          {selectedPaper.link && (
                            <button className="btn-primary" onClick={() => handleOpenExternal(selectedPaper.link!)}>
                              Open Source
                            </button>
                          )}
                          {selectedPaper.externalPdfUrl && (
                            <button className="btn-secondary" onClick={() => handleOpenExternal(selectedPaper.externalPdfUrl!)}>
                              Open PDF
                            </button>
                          )}
                        </div>
                      </div>
                    )}

                  </div>
                </div>
              ) : (
                <div className="empty-state">
                  {papers.length === 0 ? (
                    <div className="empty-state-content">
                      <h2>Welcome to ResearchHub</h2>
                      <p>Import a PDF to start reading and annotating.</p>
                      <button className="btn-primary" onClick={() => void handleBrowseImport()}>
                        Import PDF
                      </button>
                    </div>
                  ) : (
                    <p>Select a paper to view</p>
                  )}
                </div>
              )}
            </div>
          </div>
        )}

        {/* ── NOTEBOOKS ───────────────────────────────────────────── */}
        {viewMode === "notebooks" && (
          <div className="notebooks-view">
            <div className="notebooks-sidebar">
              <div className="view-header">
                <h2>Folders</h2>
                <button className="btn-icon" onClick={() => void handleCreateFolder()}>+</button>
              </div>
              <div className="folder-list">
                {sortedNoteFolders.map((folder) => (
                  <div
                    key={folder}
                    className={`folder-item ${selectedFolder === folder ? "active" : ""}`}
                    onClick={() => handleSelectFolder(folder)}
                  >
                    <span className="folder-name">{folder}</span>
                    <div className="folder-actions">
                      <button
                        className="btn-icon-tiny"
                        onClick={(e) => {
                          e.stopPropagation();
                          void handleRenameFolder(folder);
                        }}
                      >
                        ✎
                      </button>
                      <button
                        className="btn-icon-tiny"
                        onClick={(e) => {
                          e.stopPropagation();
                          void handleDeleteFolder(folder);
                        }}
                      >
                        ×
                      </button>
                    </div>
                  </div>
                ))}
                {sortedNoteFolders.length === 0 && (
                  <p className="text-muted">No folders yet</p>
                )}
              </div>

              {selectedFolder && (
                <>
                  <div className="view-header" style={{ marginTop: 24 }}>
                    <h3>Notes</h3>
                    <button className="btn-icon" onClick={() => void handleCreateNote()}>+</button>
                  </div>
                  <div className="file-list">
                    {noteFilesLoading && <p className="text-muted">Loading notes...</p>}
                    {sortedNoteFiles.map((file) => (
                      <div
                        key={file}
                        className={`file-item ${selectedNote === file ? "active" : ""}`}
                        onClick={() => setSelectedNote(file)}
                      >
                        <span className="file-name">{file.replace(".md", "")}</span>
                        <div className="file-actions">
                          <button
                            className="btn-icon-tiny"
                            onClick={(e) => {
                              e.stopPropagation();
                              void handleRenameNote(file);
                            }}
                          >
                            ✎
                          </button>
                          <button
                            className="btn-icon-tiny"
                            onClick={(e) => {
                              e.stopPropagation();
                              void handleDeleteNote(file);
                            }}
                          >
                            ×
                          </button>
                        </div>
                      </div>
                    ))}
                    {noteFiles.length === 0 && (
                      <p className="text-muted">No notes yet</p>
                    )}
                  </div>
                </>
              )}
            </div>

            {selectedFolder && selectedNote ? (
              <div className="note-editor">
                <div className="editor-header">
                  <h2>{selectedNote.replace(".md", "")}</h2>
                  <div className="editor-header-actions">
                    <span className="auto-save-badge">Auto-saves</span>
                    <button
                      className="btn-secondary"
                      onClick={async () => {
                        await callResearchAPI(
                          "saveNoteContent",
                          selectedFolder,
                          selectedNote,
                          noteContent
                        );
                        setStatus("Saved");
                      }}
                    >
                      Save now
                    </button>
                  </div>
                </div>
                <div className="editor-grid">
                  <div className="editor-pane">
                    <textarea
                      value={noteContent}
                      onChange={(e) => handleNoteChange(e.target.value)}
                      placeholder="Write your notes in Markdown..."
                      spellCheck
                    />
                  </div>
                  <div className="preview-pane">
                    <div className="markdown-preview">
                      <ReactMarkdown
                        remarkPlugins={[remarkGfm, remarkMath]}
                        rehypePlugins={[rehypeKatex]}
                        components={{
                          a: ({ href, children }) => {
                            const value = href ?? "";
                            if (value.startsWith("rh://paper/")) {
                              const paperId = value.replace("rh://paper/", "");
                              return (
                                <button
                                  className="internal-link-button"
                                  onClick={() => openPaperFromResult(paperId)}
                                >
                                  {children}
                                </button>
                              );
                            }

                            if (value.startsWith("rh://note/")) {
                              const [, folder, fileName] = value.match(/^rh:\/\/note\/([^/]+)\/(.+)$/) ?? [];
                              if (folder && fileName) {
                                return (
                                  <button
                                    className="internal-link-button"
                                    onClick={() => openNoteFromResult(decodeURIComponent(folder), decodeURIComponent(fileName))}
                                  >
                                    {children}
                                  </button>
                                );
                              }
                            }

                            return (
                              <a href={value} onClick={(event) => {
                                event.preventDefault();
                                if (value) {
                                  handleOpenExternal(value);
                                }
                              }}>
                                {children}
                              </a>
                            );
                          }
                        }}
                      >
                        {renderedNoteContent}
                      </ReactMarkdown>
                    </div>
                    {(noteLinkGraph.links.length > 0 || noteLinkGraph.backlinks.length > 0) && (
                      <div className="note-links-panel">
                        {noteLinkGraph.links.length > 0 && (
                          <div className="project-section">
                            <h4>Links</h4>
                            {noteLinkGraph.links.map((link) => (
                              <button
                                key={link.id}
                                className="internal-link-chip"
                                onClick={() => {
                                  if (link.targetType === "paper" && link.paperId) {
                                    openPaperFromResult(link.paperId);
                                  } else if (link.folder && link.fileName) {
                                    openNoteFromResult(link.folder, link.fileName);
                                  }
                                }}
                              >
                                {link.label}
                              </button>
                            ))}
                          </div>
                        )}
                        {noteLinkGraph.backlinks.length > 0 && (
                          <div className="project-section">
                            <h4>Backlinks</h4>
                            {noteLinkGraph.backlinks.map((link) => (
                              <button
                                key={link.id}
                                className="internal-link-chip"
                                onClick={() => openNoteFromResult(link.folder, link.fileName)}
                              >
                                {link.label}
                              </button>
                            ))}
                          </div>
                        )}
                      </div>
                    )}
                  </div>
                </div>
              </div>
            ) : (
              <div className="empty-state">
                <div className="empty-state-content">
                  <h2>Notebooks</h2>
                  <p>Create a folder and note to get started.</p>
                  <button className="btn-primary" onClick={() => void handleCreateFolder()}>
                    New Folder
                  </button>
                </div>
              </div>
            )}
          </div>
        )}

        {/* ── SEARCH ──────────────────────────────────────────────── */}
        {viewMode === "search" && (
          <KnowledgeSearchView
            mode={searchMode}
            setMode={setSearchMode}
            query={searchMode === "discovery" ? discoveryTopic : searchQuery}
            setQuery={(value) => {
              if (searchMode === "discovery") {
                setDiscoveryTopic(value);
              } else {
                setSearchQuery(value);
              }
            }}
            busy={busy}
            libraryResults={librarySearchResults}
            scholarlyResults={searchResults}
            discoveryResults={discoveryResults}
            savedSearches={savedSearches}
            duplicates={duplicates}
            watchFolders={watchFolders}
            onRunSearch={runSearch}
            onSaveCurrentSearch={handleSaveCurrentSearch}
            onRefreshSavedSearch={handleRefreshSavedSearch}
            onDeleteSavedSearch={handleDeleteSavedSearch}
            onOpenPaper={openPaperFromResult}
            onOpenNote={openNoteFromResult}
            onOpenExternal={handleOpenExternal}
            onMergeDuplicate={handleMergeDuplicateGroup}
            onAddWatchFolder={handleAddWatchFolder}
            onRemoveWatchFolder={handleRemoveWatchFolder}
            onImportIdentifier={handleImportIdentifier}
            onCreateBackup={handleCreateBackup}
            onRestoreBackup={handleRestoreBackup}
          />
        )}

        {/* ── EXPLORER ───────────────────────────────────────────── */}
        {viewMode === "explorer" && (
          <ExplorerView
            papers={papers}
            selectedPaperId={citationFocusPaperId}
            setSelectedPaperId={handleSelectCitationFocus}
            graph={citationGraph}
            onRefresh={() => void refreshCitationGraph()}
            onOpenExternal={handleOpenExternal}
            onOpenPaper={openPaperFromResult}
          />
        )}

        {/* ── AI ASSISTANT ────────────────────────────────────────── */}
        {viewMode === "ai" && (
          <div className="ai-view">
            <div className="view-header">
              <h2>AI Research Assistant</h2>
              <p className="view-subtitle">
                Ask questions with your preferred AI model and select paper context from your library
              </p>
            </div>

            {papers.length === 0 ? (
              <div className="empty-state-inline">
                <p>Import papers first, then select one as context for the AI assistant.</p>
              </div>
            ) : (
              <div className="ai-layout">
                <div className="ai-paper-picker">
                  <h3>Context Papers</h3>
                  <p className="text-muted">Select one paper for contextual Q&A or several papers for compare/synthesis workflows.</p>
                  <input
                    className="ai-paper-search"
                    type="text"
                    value={aiPaperSearchQuery}
                    onChange={(e) => setAiPaperSearchQuery(e.target.value)}
                    placeholder="Search papers by title, author, year..."
                  />
                  <div className="ai-paper-list">
                    {aiContextPapers.map((paper) => (
                      <button
                        key={paper.id}
                        className={`ai-paper-item ${aiSelectedPaperIds.includes(paper.id) ? "active" : ""}`}
                        onClick={() => {
                          setAiSelectedPaperId(paper.id);
                          setAiSelectedPaperIds((current) =>
                            current.includes(paper.id)
                              ? current.filter((id) => id !== paper.id)
                              : [...current, paper.id]
                          );
                        }}
                      >
                        <span className="multi-select-check">{aiSelectedPaperIds.includes(paper.id) ? "✓" : ""}</span>
                        <strong>{paper.title}</strong>
                        <span>{formatPaperSubtitle(paper)}</span>
                      </button>
                    ))}
                    {aiContextPapers.length === 0 && (
                      <p className="text-muted">No papers match your search.</p>
                    )}
                  </div>
                </div>

                <div className="ai-content">
                  {aiSelectedPapers.length > 0 ? (
                    <div className="paper-context">
                      <h3>{aiSelectedPapers.length === 1 ? aiSelectedPapers[0].title : `${aiSelectedPapers.length} papers selected`}</h3>
                      <p>
                        {aiSelectedPapers.length === 1
                          ? formatPaperSubtitle(aiSelectedPapers[0])
                          : "Use compare, agreement/disagreement, and literature review prompts across the selected set."}
                      </p>
                    </div>
                  ) : (
                    <div className="paper-context">
                      <h3>Select context papers</h3>
                      <p>Choose one or more papers from the list to ask contextual questions.</p>
                    </div>
                  )}

                  <div className="quick-questions">
                    {[
                      ["Summarize the key findings in a short paragraph", "Summarize"],
                      ["Compare the selected papers and explain their main differences in methodology, evidence, and conclusions.", "Compare"],
                      ["Where do the selected papers agree and disagree? Highlight the strongest evidence on each side.", "Agree vs Disagree"],
                      ["Draft a short literature review that synthesizes the selected papers into one coherent narrative.", "Lit Review"],
                      ["What are the limitations of the selected paper or paper set?", "Limitations"],
                      ["What practical applications emerge across these papers?", "Applications"],
                    ].map(([q, label]) => (
                      <button
                        key={label}
                        className="quick-btn"
                        onClick={() => setAiQuestion(q)}
                      >
                        {label}
                      </button>
                    ))}
                  </div>

                  <textarea
                    className="ai-input"
                    value={aiQuestion}
                    onChange={(e) => setAiQuestion(e.target.value)}
                    placeholder="Ask anything about the selected paper or selected paper set..."
                    rows={3}
                    onKeyDown={(e) => {
                      if (e.key === "Enter" && (e.metaKey || e.ctrlKey)) void runAI();
                    }}
                  />

                  <div className="ai-controls">
                    <select
                      className="ai-select"
                      value={aiSettings.provider}
                      onChange={(e) => handleAIProviderChange(e.target.value as AIProvider)}
                    >
                      {AI_PROVIDER_OPTIONS.map((option) => (
                        <option key={`ai-provider-inline-${option.id}`} value={option.id}>
                          {option.label}
                        </option>
                      ))}
                    </select>
                    <select
                      className="ai-select"
                      value={
                        isCustomAIModel(aiSettings.provider, getSelectedAIModel(aiSettings))
                          ? CUSTOM_MODEL_SENTINEL
                          : getSelectedAIModel(aiSettings)
                      }
                      onChange={(e) => {
                        const nextValue = e.target.value;
                        if (nextValue === CUSTOM_MODEL_SENTINEL) {
                          return;
                        }
                        handleAIModelChange(nextValue);
                      }}
                    >
                      {renderModelOptions(aiSettings.provider)}
                      <option value={CUSTOM_MODEL_SENTINEL}>Custom model...</option>
                    </select>
                    <input
                      className="api-key-input ai-model-input"
                      type="text"
                      value={aiSettings.models[aiSettings.provider]}
                      onChange={(e) => handleAIModelChange(e.target.value)}
                      placeholder={getDefaultModel(aiSettings.provider)}
                    />
                    <div className="ai-provider-hint">
                      Provider: {AI_PROVIDER_OPTIONS.find((option) => option.id === aiSettings.provider)?.label} · Model: {getSelectedAIModel(aiSettings)}
                    </div>
                    <button
                      className="btn-secondary"
                      onClick={() => setAiSettingsModalOpen(true)}
                    >
                      AI Settings
                    </button>
                    <button
                      className="btn-primary"
                      onClick={() => void runAI()}
                      disabled={busy || !aiQuestion.trim() || aiSelectedPaperIds.length === 0}
                    >
                      {busy ? <Spinner size="small" /> : aiSelectedPaperIds.length > 1 ? "Run Cross-Paper AI" : "Ask AI"}
                    </button>
                  </div>

                  {aiAnswer && (
                    <div className="ai-answer">
                      <div className="answer-header">
                        <strong>Answer</strong>
                        <span className="model-badge">{aiAnswer.usedModel}</span>
                      </div>
                      <div className="markdown-preview">
                        <ReactMarkdown remarkPlugins={[remarkGfm]}>
                          {aiAnswer.answer}
                        </ReactMarkdown>
                      </div>
                    </div>
                  )}

                  {aiHistory.length > 1 && (
                    <div className="ai-history">
                      <h3>Previous Questions</h3>
                      {aiHistory.slice(1).map((item, i) => (
                        <div key={i} className="ai-history-item">
                          <p>{item.answer.slice(0, 150)}...</p>
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              </div>
            )}
          </div>
        )}
      </main>

      {/* ── MODALS ────────────────────────────────────────────────── */}

      {/* Paper Modal */}
      <Modal
        isOpen={paperModalOpen}
        onClose={closePaperModal}
        title={paperModalMode === "import" ? "Review Imported Paper" : "Edit Paper"}
      >
        <div className="modal-form">
          <label>
            <span>Category</span>
            <select
              value={paperFormCategoryId}
              onChange={(e) => setPaperFormCategoryId(e.target.value)}
            >
              {sortedCategories.map((category) => (
                <option key={category.id} value={category.id}>
                  {category.name}
                </option>
              ))}
            </select>
          </label>
          <label>
            <span>Title</span>
            <input
              type="text"
              value={paperFormTitle}
              onChange={(e) => setPaperFormTitle(e.target.value)}
              placeholder="Paper title"
              autoFocus
              onKeyDown={(e) => e.key === "Enter" && paperFormTitle.trim() && void savePaperEdits()}
            />
          </label>
          <label>
            <span>Year</span>
            <input
              type="text"
              value={paperFormYear}
              onChange={(e) => setPaperFormYear(e.target.value)}
              placeholder="e.g. 2026"
            />
          </label>
          <label>
            <span>Authors</span>
            <textarea
              value={paperFormAuthors}
              onChange={(e) => setPaperFormAuthors(e.target.value)}
              rows={4}
              placeholder="Comma, semicolon, or line separated author names"
            />
          </label>
          <label>
            <span>Abstract</span>
            <textarea
              value={paperFormAbstract}
              onChange={(e) => setPaperFormAbstract(e.target.value)}
              rows={5}
              placeholder="Paper abstract"
            />
          </label>
          <label>
            <span>Link</span>
            <input
              type="text"
              value={paperFormLink}
              onChange={(e) => setPaperFormLink(e.target.value)}
              placeholder="https://..."
            />
          </label>
          <label>
            <span>DOI</span>
            <input
              type="text"
              value={paperFormDoi}
              onChange={(e) => setPaperFormDoi(e.target.value)}
              placeholder="10.xxxx/..."
            />
          </label>
          <label>
            <span>ISBN</span>
            <input
              type="text"
              value={paperFormIsbn}
              onChange={(e) => setPaperFormIsbn(e.target.value)}
              placeholder="ISBN"
            />
          </label>
          <label>
            <span>Publisher</span>
            <input
              type="text"
              value={paperFormPublisher}
              onChange={(e) => setPaperFormPublisher(e.target.value)}
              placeholder="Publisher"
            />
          </label>
          <label>
            <span>Catalogue</span>
            <input
              type="text"
              value={paperFormCatalogue}
              onChange={(e) => setPaperFormCatalogue(e.target.value)}
              placeholder="Catalogue"
            />
          </label>
          <label>
            <span>Issue</span>
            <input
              type="text"
              value={paperFormIssue}
              onChange={(e) => setPaperFormIssue(e.target.value)}
              placeholder="Issue"
            />
          </label>
          <label>
            <span>Pages</span>
            <input
              type="text"
              value={paperFormPages}
              onChange={(e) => setPaperFormPages(e.target.value)}
              placeholder="Pages"
            />
          </label>
          <label>
            <span>Series</span>
            <input
              type="text"
              value={paperFormSeries}
              onChange={(e) => setPaperFormSeries(e.target.value)}
              placeholder="Series"
            />
          </label>
          <label>
            <span>Citation (BibTeX)</span>
            <textarea
              className="citation-textarea"
              value={paperFormCitationBibtex}
              onChange={(e) => setPaperFormCitationBibtex(e.target.value)}
              rows={8}
              placeholder="@article{...}"
            />
          </label>
          <div className="modal-actions">
            <button className="btn-secondary" onClick={() => closePaperModal(false)}>
              {paperModalMode === "import" ? "Skip" : "Cancel"}
            </button>
            <button
              className="btn-primary"
              onClick={() => void savePaperEdits()}
              disabled={!paperFormTitle.trim() || busy}
            >
              {paperModalMode === "import" ? "Save & Continue" : "Save"}
            </button>
          </div>
        </div>
      </Modal>

      <Modal
        isOpen={identifierImportModalOpen}
        onClose={closeIdentifierImportModal}
        title="Import from arXiv"
      >
        <div className="modal-form">
          <p className="text-muted">
            Paste an arXiv link or id. This uses the same quick-import flow as Search and also accepts DOI and direct PDF URLs.
          </p>
          <input
            type="text"
            value={identifierImportValue}
            onChange={(e) => setIdentifierImportValue(e.target.value)}
            placeholder="https://arxiv.org/abs/..., 2401.12345, 10.xxxx/..."
            autoFocus
            onKeyDown={(e) => {
              if (e.key === "Enter" && identifierImportValue.trim() && !busy) {
                void submitIdentifierImportModal();
              }
            }}
          />
          <div className="modal-actions">
            <button className="btn-secondary" onClick={closeIdentifierImportModal} disabled={busy}>
              Cancel
            </button>
            <button
              className="btn-primary"
              onClick={() => void submitIdentifierImportModal()}
              disabled={busy || !identifierImportValue.trim()}
            >
              {busy ? <Spinner size="small" /> : "Import"}
            </button>
          </div>
        </div>
      </Modal>

      {/* Category Modal */}
      <Modal
        isOpen={categoryModalOpen}
        onClose={() => setCategoryModalOpen(false)}
        title={editingCategoryId ? "Edit Category" : "New Category"}
      >
        <div className="modal-form">
          <label>
            <span>Name</span>
            <input
              type="text"
              value={categoryName}
              onChange={(e) => setCategoryName(e.target.value)}
              placeholder="e.g. Machine Learning"
              autoFocus
              onKeyDown={(e) => e.key === "Enter" && categoryName.trim() && void saveCategory()}
            />
          </label>
          <label>
            <span>Color</span>
            <div className="category-color-palette" role="radiogroup" aria-label="Category color palette">
              {CATEGORY_COLOR_PALETTE.map((color, index) => (
                <button
                  key={`category-color-${color}`}
                  type="button"
                  className={`category-color-swatch ${categoryColor === color ? "active" : ""}`}
                  style={{ backgroundColor: color }}
                  onClick={() => setCategoryColor(color)}
                  aria-label={`Select color option ${index + 1}`}
                  aria-pressed={categoryColor === color}
                />
              ))}
            </div>
          </label>
          <div className="modal-actions">
            <button className="btn-secondary" onClick={() => setCategoryModalOpen(false)}>
              Cancel
            </button>
            <button
              className="btn-primary"
              onClick={() => void saveCategory()}
              disabled={!categoryName.trim()}
            >
              Save
            </button>
          </div>
        </div>
      </Modal>

      {/* AI Settings Modal */}
      <Modal
        isOpen={aiSettingsModalOpen}
        onClose={() => setAiSettingsModalOpen(false)}
        title="AI Settings"
      >
        <div className="modal-form">
          <label>
            <span>Default Provider</span>
            <select
              value={aiSettings.provider}
              onChange={(e) => handleAIProviderChange(e.target.value as AIProvider)}
            >
              {AI_PROVIDER_OPTIONS.map((provider) => (
                <option key={provider.id} value={provider.id}>
                  {provider.label}
                </option>
              ))}
            </select>
          </label>

          <label>
            <span>Model Preset</span>
            <select
              value={
                isCustomAIModel(aiSettings.provider, getSelectedAIModel(aiSettings))
                  ? CUSTOM_MODEL_SENTINEL
                  : getSelectedAIModel(aiSettings)
              }
              onChange={(e) => {
                const nextValue = e.target.value;
                if (nextValue === CUSTOM_MODEL_SENTINEL) {
                  return;
                }
                handleAIModelChange(nextValue);
              }}
            >
              {renderModelOptions(aiSettings.provider)}
              <option value={CUSTOM_MODEL_SENTINEL}>Custom model...</option>
            </select>
          </label>

          <label>
            <span>Custom Model ID</span>
            <input
              type="text"
              value={aiSettings.models[aiSettings.provider]}
              onChange={(e) => handleAIModelChange(e.target.value)}
              placeholder={getDefaultModel(aiSettings.provider)}
            />
          </label>

          <p className="text-muted">Each provider keeps its own saved model. Choose a preset to fill the field, or type any custom model id below.</p>
          <p className="text-muted">Configure API keys for the providers you want to use.</p>

          {AI_PROVIDER_OPTIONS.map((provider) => (
            <label key={`ai-key-${provider.id}`}>
              <span>{provider.label} API Key</span>
              <input
                type="password"
                value={aiSettings.keys[provider.id]}
                onChange={(e) => handleAIKeyChange(provider.id, e.target.value)}
                placeholder={provider.keyPlaceholder}
              />
            </label>
          ))}

          <div className="modal-actions">
            <button className="btn-secondary" onClick={() => setAiSettingsModalOpen(false)}>
              Close
            </button>
          </div>
        </div>
      </Modal>

      {/* Input Modal (replaces all prompt() calls) */}
      <Modal
        isOpen={inputModalOpen}
        onClose={() => {
          setInputModalOpen(false);
          inputModalResolveRef.current?.(null);
          inputModalResolveRef.current = null;
        }}
        title={inputModalTitle}
      >
        <div className="modal-form">
          <input
            type="text"
            value={inputModalValue}
            onChange={(e) => setInputModalValue(e.target.value)}
            autoFocus
            onKeyDown={(e) => {
              if (e.key === "Enter" && inputModalValue.trim()) {
                setInputModalOpen(false);
                inputModalResolveRef.current?.(inputModalValue.trim());
                inputModalResolveRef.current = null;
              }
            }}
          />
          <div className="modal-actions">
            <button
              className="btn-secondary"
              onClick={() => {
                setInputModalOpen(false);
                inputModalResolveRef.current?.(null);
                inputModalResolveRef.current = null;
              }}
            >
              Cancel
            </button>
            <button
              className="btn-primary"
              onClick={() => {
                setInputModalOpen(false);
                inputModalResolveRef.current?.(inputModalValue.trim() || null);
                inputModalResolveRef.current = null;
              }}
              disabled={!inputModalValue.trim()}
            >
              OK
            </button>
          </div>
        </div>
      </Modal>

      {/* Confirm Modal */}
      <Modal
        isOpen={confirmModalOpen}
        onClose={() => {
          setConfirmModalOpen(false);
          confirmModalResolveRef.current?.(false);
          confirmModalResolveRef.current = null;
        }}
        title="Confirm"
      >
        <div className="modal-form">
          <p style={{ fontSize: 14, color: "var(--text-secondary)", marginBottom: 8 }}>
            {confirmModalMessage}
          </p>
          <div className="modal-actions">
            <button
              className="btn-secondary"
              onClick={() => {
                setConfirmModalOpen(false);
                confirmModalResolveRef.current?.(false);
                confirmModalResolveRef.current = null;
              }}
            >
              Cancel
            </button>
            <button
              className="btn-danger"
              onClick={() => {
                setConfirmModalOpen(false);
                confirmModalResolveRef.current?.(true);
                confirmModalResolveRef.current = null;
              }}
            >
              Delete
            </button>
          </div>
        </div>
      </Modal>
    </div>
  );
}
