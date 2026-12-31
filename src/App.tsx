import { type ReactNode, useCallback, useEffect, useMemo, useRef, useState } from "react";
import type {
  AIAnswer,
  Category,
  DiscoverPaper,
  CitationGraph,
  DuplicateGroup,
  LibrarySearchResult,
  NoteLinkGraph,
  PaperRecord,
  SavedSearch,
  WatchFolderRecord
} from "./types";
import { api, errorMessage, onMenuEvent } from "./lib/api";
import {
  type AISettingsState,
  getModelLabel,
  getProviderLabel,
  getSelectedModel,
  loadAISettings,
  saveAISettings,
  selectionPrompt
} from "./lib/ai";
import {
  CATEGORY_COLOR_PALETTE,
  type LibraryScope,
  readLocal,
  type ThemePreference,
  type ViewName,
  UNCATEGORIZED_ID,
  writeLocal
} from "./lib/view";
import { pluralize, stripMd, toNoteFileName } from "./lib/format";
import { renderNotebookContent } from "./notebookLinks";
import { sortCategoriesForDisplay, sortStringsAlphabetically } from "./sorting";
import { Sidebar } from "./components/Sidebar";
import { Menu, Toast, type ToastState, type ToastTone } from "./components/ui";
import type { ChatTurn } from "./components/ChatPanel";
import type { PaperFormState } from "./components/PaperForm";
import { patchFromForm } from "./components/PaperForm";
import type { SelectionAction } from "./components/PdfViewer";
import {
  IconBookmark,
  IconBookmarkFilled,
  IconChevronRight,
  IconCopy,
  IconDownload,
  IconExternal,
  IconHighlighter,
  IconInfo,
  IconPanel,
  IconPen,
  IconPlus,
  IconQuote,
  IconSearch,
  IconSparkle,
  IconUpload
} from "./components/icons";
import { LibraryView, type PaperActions } from "./views/LibraryView";
import { ReaderView, type ReaderPanel } from "./views/ReaderView";
import { NotebooksView, type SaveState } from "./views/NotebooksView";
import { SearchView, type LibrarySearchMode } from "./views/SearchView";
import { DiscoverView } from "./views/DiscoverView";
import { ExplorerView } from "./views/ExplorerView";
import { AssistantView } from "./views/AssistantView";
import {
  AddItemModal,
  type BatchImportResult,
  CategoryModal,
  ConfirmModal,
  type ConfirmRequest,
  ImportReviewModal,
  PromptModal,
  type PromptRequest
} from "./modals/Modals";
import { SettingsModal, type SettingsTab } from "./modals/SettingsModal";

const VIEW_TITLES: Record<ViewName, string> = {
  library: "My Library",
  reader: "My Library",
  notebooks: "Notebooks",
  search: "Search",
  discover: "Discover",
  explorer: "Citation explorer",
  assistant: "Assistant"
};

const MENU_VIEW_MAP: Record<string, ViewName> = {
  library: "library",
  notebooks: "notebooks",
  search: "search",
  explorer: "explorer",
  ai: "assistant",
  assistant: "assistant",
  discover: "discover"
};

let turnCounter = 0;

function isTypingTarget(target: EventTarget | null) {
  const element = target as HTMLElement | null;
  return Boolean(element && (element.isContentEditable || ["INPUT", "TEXTAREA", "SELECT"].includes(element.tagName)));
}

export default function App() {
  /* ── Core data ─────────────────────────────────────────────────── */
  const [papers, setPapers] = useState<PaperRecord[]>([]);
  const [categories, setCategories] = useState<Category[]>([]);
  const [loaded, setLoaded] = useState(false);
  const papersRef = useRef(papers);
  papersRef.current = papers;

  /* ── Navigation ────────────────────────────────────────────────── */
  const [view, setView] = useState<ViewName>("library");
  const [scope, setScope] = useState<LibraryScope>({ kind: "all" });
  const [readerPaperId, setReaderPaperId] = useState<string | null>(null);
  const [readerPanel, setReaderPanel] = useState<ReaderPanel | null>(null);
  const [sidebarHidden, setSidebarHidden] = useState(() => readLocal("rh-sidebar", "shown", ["shown", "hidden"]) === "hidden");
  const filterInputRef = useRef<HTMLInputElement | null>(null);
  const searchInputRef = useRef<HTMLInputElement | null>(null);

  /* ── Theme ─────────────────────────────────────────────────────── */
  const [theme, setTheme] = useState<ThemePreference>(() =>
    readLocal<ThemePreference>("rh-theme-pref", "system", ["system", "light", "dark"])
  );
  const [systemDark, setSystemDark] = useState(() => window.matchMedia("(prefers-color-scheme: dark)").matches);
  const isDark = theme === "dark" || (theme === "system" && systemDark);

  /* ── Feedback ──────────────────────────────────────────────────── */
  const [toast, setToast] = useState<ToastState>(null);
  const [busy, setBusy] = useState(false);
  const [fileDragActive, setFileDragActive] = useState(false);
  const fileDragDepth = useRef(0);
  const [draggedPaperIds, setDraggedPaperIds] = useState<string[] | null>(null);

  /* ── Modals ────────────────────────────────────────────────────── */
  const [addItemOpen, setAddItemOpen] = useState(false);
  const [categoryModal, setCategoryModal] = useState<{ open: boolean; editingId: string | null }>({ open: false, editingId: null });
  const [settings, setSettings] = useState<{ open: boolean; tab: SettingsTab }>({ open: false, tab: "general" });
  const [promptRequest, setPromptRequest] = useState<PromptRequest | null>(null);
  const promptResolver = useRef<((value: string | null) => void) | null>(null);
  const [confirmRequest, setConfirmRequest] = useState<ConfirmRequest | null>(null);
  const confirmResolver = useRef<((ok: boolean) => void) | null>(null);
  const [reviewQueue, setReviewQueue] = useState<PaperRecord[]>([]);

  /* ── Workspace ─────────────────────────────────────────────────── */
  const [savedSearches, setSavedSearches] = useState<SavedSearch[]>([]);
  const [duplicates, setDuplicates] = useState<DuplicateGroup[]>([]);
  const [watchFolders, setWatchFolders] = useState<WatchFolderRecord[]>([]);

  /* ── Search & discover ─────────────────────────────────────────── */
  const [searchMode, setSearchMode] = useState<LibrarySearchMode>("library");
  const [searchQuery, setSearchQuery] = useState("");
  const [searchResults, setSearchResults] = useState<LibrarySearchResult[]>([]);
  const [searchBusy, setSearchBusy] = useState(false);
  const [searchHasRun, setSearchHasRun] = useState(false);
  const [discoverRequest, setDiscoverRequest] = useState<{ kind: "topic" | "search"; value: string; nonce: number } | null>(null);
  const [openAlexKey, setOpenAlexKey] = useState<string>(() => readLocal<string>("rh-openalex-key", ""));

  /* ── AI ────────────────────────────────────────────────────────── */
  const [aiSettings, setAiSettings] = useState<AISettingsState>(() => loadAISettings());
  const [chats, setChats] = useState<Record<string, ChatTurn[]>>({});
  const [assistantIds, setAssistantIds] = useState<string[]>([]);

  /* ── Notebooks ─────────────────────────────────────────────────── */
  const [noteFolders, setNoteFolders] = useState<string[]>([]);
  const [noteRefs, setNoteRefs] = useState<Array<{ folder: string; fileName: string }>>([]);
  const [selectedFolder, setSelectedFolder] = useState("");
  const [selectedNote, setSelectedNote] = useState("");
  const [noteContent, setNoteContent] = useState("");
  const [noteSaveState, setNoteSaveState] = useState<SaveState>("saved");
  const [noteLinkGraph, setNoteLinkGraph] = useState<NoteLinkGraph>({ links: [], backlinks: [] });
  const pendingNote = useRef<{ folder: string; fileName: string; content: string } | null>(null);
  const noteTimer = useRef<ReturnType<typeof setTimeout> | null>(null);

  /* ── Explorer ──────────────────────────────────────────────────── */
  const [explorerFocusId, setExplorerFocusId] = useState<string | null>(null);
  const [citationGraph, setCitationGraph] = useState<CitationGraph | null>(null);
  const [graphLoading, setGraphLoading] = useState(false);

  /* ── Derived ───────────────────────────────────────────────────── */
  const sortedCategories = useMemo(() => sortCategoriesForDisplay(categories), [categories]);
  const categoryById = useMemo(() => new Map(categories.map((category) => [category.id, category])), [categories]);
  const categoryCounts = useMemo(() => {
    const counts: Record<string, number> = {};
    for (const paper of papers) counts[paper.categoryId] = (counts[paper.categoryId] ?? 0) + 1;
    return counts;
  }, [papers]);
  const readingCount = useMemo(() => papers.filter((paper) => paper.readingList).length, [papers]);
  const readerPaper = useMemo(() => papers.find((paper) => paper.id === readerPaperId) ?? null, [papers, readerPaperId]);
  const scopeCategory = scope.kind === "category" ? categoryById.get(scope.id) : undefined;
  const modelLabel = `${getProviderLabel(aiSettings.provider).split(" ")[0]} · ${getModelLabel(aiSettings.provider, getSelectedModel(aiSettings))}`;
  const renderNoteLinks = useCallback((markdown: string) => renderNotebookContent(markdown, papers, noteRefs), [papers, noteRefs]);
  const renderedNote = useMemo(() => renderNoteLinks(noteContent), [renderNoteLinks, noteContent]);

  /* ── Toast helpers ─────────────────────────────────────────────── */

  const notify = useCallback((message: string, tone: ToastTone = "info") => {
    setToast({ id: Date.now() + Math.random(), message, tone });
  }, []);

  const reportError = useCallback(
    (error: unknown, fallback: string) => notify(errorMessage(error, fallback), "error"),
    [notify]
  );

  useEffect(() => {
    if (!toast || toast.tone === "progress") return;
    const long = toast.tone === "error" || toast.message.length > 90;
    const timer = setTimeout(() => setToast((current) => (current?.id === toast.id ? null : current)), long ? 7000 : 3500);
    return () => clearTimeout(timer);
  }, [toast]);

  // A message left by an action that reloads the window (e.g. deleting the library).
  useEffect(() => {
    const flash = sessionStorage.getItem("rh-flash");
    if (!flash) return;
    sessionStorage.removeItem("rh-flash");
    try {
      const { message, tone } = JSON.parse(flash) as { message?: string; tone?: ToastTone };
      if (message) notify(message, tone ?? "info");
    } catch {
      // Ignore a malformed message.
    }
  }, [notify]);

  /* ── Prompt / confirm as promises ──────────────────────────────── */

  const askText = useCallback((request: PromptRequest) => {
    return new Promise<string | null>((resolve) => {
      promptResolver.current = resolve;
      setPromptRequest(request);
    });
  }, []);

  const confirm = useCallback((request: ConfirmRequest) => {
    return new Promise<boolean>((resolve) => {
      confirmResolver.current = resolve;
      setConfirmRequest(request);
    });
  }, []);

  /* ── Theme & preferences ───────────────────────────────────────── */

  useEffect(() => {
    const media = window.matchMedia("(prefers-color-scheme: dark)");
    const handle = (event: MediaQueryListEvent) => setSystemDark(event.matches);
    media.addEventListener("change", handle);
    return () => media.removeEventListener("change", handle);
  }, []);

  useEffect(() => {
    if (theme === "system") document.documentElement.removeAttribute("data-theme");
    else document.documentElement.setAttribute("data-theme", theme);
    writeLocal("rh-theme-pref", theme);
  }, [theme]);

  useEffect(() => writeLocal("rh-sidebar", sidebarHidden ? "hidden" : "shown"), [sidebarHidden]);
  useEffect(() => saveAISettings(aiSettings), [aiSettings]);
  useEffect(() => writeLocal("rh-openalex-key", openAlexKey.trim()), [openAlexKey]);

  /* ── Loading ───────────────────────────────────────────────────── */

  const refreshPapers = useCallback(async () => {
    const next = await api("listPapers");
    setPapers(next);
    return next;
  }, []);

  const refreshWorkspace = useCallback(async () => {
    try {
      const [nextDuplicates, nextSaved, nextWatch] = await Promise.all([
        api("listDuplicateGroups"),
        api("listSavedSearches"),
        api("listWatchFolders")
      ]);
      setDuplicates(nextDuplicates);
      setSavedSearches(nextSaved);
      setWatchFolders(nextWatch);
    } catch (error) {
      reportError(error, "Failed to load workspace data.");
    }
  }, [reportError]);

  const refreshNotes = useCallback(async () => {
    try {
      const folders = sortStringsAlphabetically(await api("listNoteFolders"));
      const refs = await Promise.all(
        folders.map(async (folder) => (await api("listNoteFiles", folder)).map((fileName) => ({ folder, fileName })))
      );
      setNoteFolders(folders);
      setNoteRefs(refs.flat());
      return folders;
    } catch (error) {
      reportError(error, "Failed to load notes.");
      return [];
    }
  }, [reportError]);

  useEffect(() => {
    void (async () => {
      try {
        const [nextPapers, nextCategories] = await Promise.all([api("listPapers"), api("listCategories")]);
        setPapers(nextPapers);
        setCategories(nextCategories);
      } catch (error) {
        reportError(error, "Failed to open your library.");
      } finally {
        setLoaded(true);
      }
      await Promise.all([refreshNotes(), refreshWorkspace()]);
    })();
  }, [refreshNotes, refreshWorkspace, reportError]);

  /* ── Navigation helpers ────────────────────────────────────────── */

  const navigate = useCallback((next: ViewName) => {
    setView(next);
  }, []);

  const selectScope = useCallback((next: LibraryScope) => {
    setScope(next);
    setView("library");
  }, []);

  // Opening a paper shows the PDF with its Details panel beside it, unless a caller asks for
  // another panel (e.g. "Ask AI" opens the assistant) or none (null).
  const openPaper = useCallback((paperId: string, panel: ReaderPanel | null = "details") => {
    setReaderPaperId(paperId);
    setReaderPanel(panel);
    setView("reader");
  }, []);

  /* ── Reading time, views, progress ─────────────────────────────── */

  useEffect(() => {
    if (view !== "reader" || !readerPaperId) return;
    const paperId = readerPaperId;
    const paper = papersRef.current.find((entry) => entry.id === paperId);
    if (!paper) return;

    let base = paper.timeSpentSeconds ?? 0;
    let unsaved = 0;
    const persist = () => {
      if (unsaved <= 0) return;
      base += unsaved;
      unsaved = 0;
      void api("updatePaperProgress", paperId, { timeSpentSeconds: base })
        .then((updated) => updated && setPapers((current) => current.map((entry) => (entry.id === updated.id ? updated : entry))))
        .catch(() => undefined);
    };

    void api("updatePaperProgress", paperId, { views: (paper.views ?? 0) + 1, lastOpenedAt: new Date().toISOString() })
      .then((updated) => updated && setPapers((current) => current.map((entry) => (entry.id === updated.id ? updated : entry))))
      .catch(() => undefined);

    // Only count time while the window is focused and visible.
    const tick = setInterval(() => {
      if (document.visibilityState === "visible" && document.hasFocus()) {
        unsaved += 1;
        if (unsaved >= 30) persist();
      }
    }, 1000);

    return () => {
      clearInterval(tick);
      persist();
    };
    // Only restart when the open paper or view changes.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [view, readerPaperId]);

  const handlePageChange = useCallback((page: number, numPages: number) => {
    const paperId = readerPaperId;
    if (!paperId || numPages <= 0) return;
    const paper = papersRef.current.find((entry) => entry.id === paperId);
    const percent = Math.round((page / numPages) * 100);
    if (!paper || percent <= (paper.readingProgress ?? 0)) return;
    if (percent < 100 && percent - (paper.readingProgress ?? 0) < 4) return;
    setPapers((current) => current.map((entry) => (entry.id === paperId ? { ...entry, readingProgress: percent } : entry)));
    void api("updatePaperProgress", paperId, { readingProgress: percent }).catch(() => undefined);
  }, [readerPaperId]);

  /* ── Imports ───────────────────────────────────────────────────── */

  const targetCategoryId = scope.kind === "category" ? scope.id : undefined;

  const fileIntoScope = useCallback(
    async (paper: PaperRecord) => {
      // Only file papers that aren't in a category yet: re-adding a paper that is already
      // filed elsewhere shouldn't move it.
      if (!targetCategoryId || paper.categoryId === targetCategoryId) return paper;
      if (paper.categoryId && paper.categoryId !== UNCATEGORIZED_ID) return paper;
      try {
        return await api("movePaperToCategory", paper.id, targetCategoryId);
      } catch {
        return paper;
      }
    },
    [targetCategoryId]
  );

  const importFiles = useCallback(
    async (paths: string[]) => {
      const pdfs = Array.from(new Set(paths)).filter((value) => value.toLowerCase().endsWith(".pdf"));
      if (!pdfs.length) {
        notify("Only PDF files can be imported.", "error");
        return;
      }
      setAddItemOpen(false);
      setBusy(true);
      const imported: PaperRecord[] = [];
      for (const [index, filePath] of pdfs.entries()) {
        notify(pdfs.length > 1 ? `Importing ${index + 1} of ${pdfs.length}…` : "Importing PDF…", "progress");
        try {
          imported.push(await fileIntoScope(await api("importPdf", filePath)));
        } catch (error) {
          reportError(error, `Could not import ${filePath.split("/").pop()}.`);
        }
      }
      setBusy(false);
      if (imported.length) {
        await refreshPapers().catch(() => undefined);
        void refreshWorkspace();
        notify(`Imported ${imported.length} ${imported.length === 1 ? "paper" : "papers"}.`, "success");
        setReviewQueue((current) => [...current, ...imported]);
      }
    },
    [fileIntoScope, notify, refreshPapers, refreshWorkspace, reportError]
  );

  const pickAndImport = useCallback(async () => {
    try {
      const files = await api("pickPdfs");
      if (files.length) await importFiles(files);
    } catch (error) {
      reportError(error, "Could not open the file picker.");
    }
  }, [importFiles, reportError]);

  const importIdentifier = useCallback(
    async (value: string, options: { open?: boolean } = { open: true }) => {
      setBusy(true);
      notify("Fetching paper…", "progress");
      try {
        const paper = await fileIntoScope(await api("importIdentifier", value));
        await refreshPapers();
        void refreshWorkspace();
        notify(`Added “${paper.title}”.`, "success");
        if (options.open) openPaper(paper.id);
        return paper;
      } catch (error) {
        reportError(error, "Could not import that link or identifier.");
        return null;
      } finally {
        setBusy(false);
      }
    },
    [fileIntoScope, notify, openPaper, refreshPapers, refreshWorkspace, reportError]
  );

  const importIdentifiers = async (values: string[]): Promise<BatchImportResult[]> => {
    setBusy(true);
    notify(`Importing ${values.length} ${values.length === 1 ? "item" : "items"}…`, "progress");
    try {
      const results = await api("batchImportIdentifiers", values);
      const filed: BatchImportResult[] = [];
      for (const result of results) {
        filed.push(result.success && result.paper ? { ...result, paper: await fileIntoScope(result.paper) } : result);
      }
      await refreshPapers();
      void refreshWorkspace();
      const imported = filed.filter((result) => result.success);
      const failed = filed.filter((result) => !result.success);
      notify(
        failed.length
          ? `Imported ${imported.length} of ${filed.length}; ${failed.length} failed.`
          : `Imported ${imported.length} ${imported.length === 1 ? "paper" : "papers"}.`,
        failed.length ? (imported.length ? "info" : "error") : "success"
      );
      return filed;
    } catch (error) {
      reportError(error, "Batch import failed.");
      return values.map((identifier) => ({ success: false, identifier, error: errorMessage(error, "Import failed.") }));
    } finally {
      setBusy(false);
    }
  };

  const saveReview = async (paper: PaperRecord, form: PaperFormState) => {
    const ok = await saveDetails(paper, form);
    if (ok) setReviewQueue((current) => current.slice(1));
  };

  /* ── Paper actions ─────────────────────────────────────────────── */

  const replacePaper = (updated: PaperRecord) =>
    setPapers((current) => current.map((paper) => (paper.id === updated.id ? updated : paper)));

  const saveDetails = async (paper: PaperRecord, form: PaperFormState): Promise<boolean> => {
    const result = patchFromForm(form);
    if ("error" in result) {
      notify(result.error, "error");
      return false;
    }
    try {
      setBusy(true);
      let updated = await api("updatePaper", paper.id, result.patch);
      if (form.categoryId !== paper.categoryId) {
        updated = await api("movePaperToCategory", paper.id, form.categoryId);
      }
      replacePaper(updated);
      void refreshWorkspace();
      notify("Details saved.", "success");
      return true;
    } catch (error) {
      reportError(error, "Failed to save details.");
      return false;
    } finally {
      setBusy(false);
    }
  };

  const toggleReadingList = async (paper: PaperRecord) => {
    try {
      const updated = await api("updatePaper", paper.id, { readingList: !paper.readingList });
      replacePaper(updated);
      notify(updated.readingList ? "Added to reading list." : "Removed from reading list.");
    } catch (error) {
      reportError(error, "Failed to update reading list.");
    }
  };

  const copyCitation = async (paperId: string, format: "bibtex" | "ris") => {
    try {
      await api("copyText", await api("exportCitations", [paperId], format));
      notify(`${format === "bibtex" ? "BibTeX" : "RIS"} copied to clipboard.`, "success");
    } catch (error) {
      reportError(error, "Failed to copy citation.");
    }
  };

  const saveCitation = async (paperId: string, format: "bibtex" | "ris") => {
    try {
      const savedPath = await api("saveCitationsToFile", [paperId], format);
      if (savedPath) notify(`Saved to ${savedPath}`, "success");
    } catch (error) {
      reportError(error, "Failed to save citation.");
    }
  };

  const deletePaper = async (paper: PaperRecord): Promise<boolean> => {
    const ok = await confirm({
      title: "Delete paper?",
      message: `“${paper.title}” and its saved PDF will be removed from your library. This can't be undone.`,
      confirmLabel: "Delete paper"
    });
    if (!ok) return false;
    try {
      await api("deletePaper", paper.id);
      if (readerPaperId === paper.id) {
        setReaderPaperId(null);
        if (view === "reader") setView("library");
      }
      setAssistantIds((current) => current.filter((id) => id !== paper.id));
      await refreshPapers();
      void refreshWorkspace();
      notify("Paper deleted.");
      return true;
    } catch (error) {
      reportError(error, "Failed to delete paper.");
      return false;
    }
  };

  const focusExplorer = useCallback(
    async (paperId: string) => {
      setExplorerFocusId(paperId);
      setGraphLoading(true);
      try {
        setCitationGraph(await api("getCitationGraph", paperId));
      } catch (error) {
        setCitationGraph(null);
        reportError(error, "Failed to build the citation graph.");
      } finally {
        setGraphLoading(false);
      }
    },
    [reportError]
  );

  const paperActions: PaperActions = {
    open: (paperId) => openPaper(paperId),
    editDetails: (paperId) => openPaper(paperId, "details"),
    toggleReadingList: (paper) => void toggleReadingList(paper),
    copyCitation: (paperId, format) => void copyCitation(paperId, format),
    saveCitation: (paperId, format) => void saveCitation(paperId, format),
    askAI: (paperId) => openPaper(paperId, "ai"),
    explore: (paperId) => {
      setView("explorer");
      void focusExplorer(paperId);
    },
    remove: (paper) => void deletePaper(paper)
  };

  useEffect(() => {
    if (view !== "explorer" || explorerFocusId) return;
    const candidate = readerPaperId ?? [...papers].sort((a, b) => (b.lastOpenedAt ?? "").localeCompare(a.lastOpenedAt ?? ""))[0]?.id;
    if (candidate) void focusExplorer(candidate);
  }, [view, explorerFocusId, readerPaperId, papers, focusExplorer]);

  /* ── Categories ────────────────────────────────────────────────── */

  const saveCategory = async (name: string, color: string) => {
    try {
      const editingId = categoryModal.editingId;
      const next = editingId
        ? await api("updateCategory", editingId, name, color)
        : await api("createCategory", name, color);
      setCategories(next);
      setCategoryModal({ open: false, editingId: null });
      if (!editingId) {
        const created = next.find((category) => category.name === name && !categories.some((existing) => existing.id === category.id));
        if (created) selectScope({ kind: "category", id: created.id });
      }
      notify(editingId ? "Category updated." : "Category created.", "success");
    } catch (error) {
      reportError(error, "Failed to save category.");
    }
  };

  const deleteCategory = async (categoryId: string) => {
    const category = categoryById.get(categoryId);
    const ok = await confirm({
      title: "Delete category?",
      message: `“${category?.name ?? "This category"}” will be removed. Its ${categoryCounts[categoryId] ?? 0} papers move to Uncategorized.`,
      confirmLabel: "Delete category"
    });
    if (!ok) return;
    try {
      setCategories(await api("deleteCategory", categoryId));
      if (scope.kind === "category" && scope.id === categoryId) setScope({ kind: "all" });
      await refreshPapers();
      notify("Category deleted.");
    } catch (error) {
      reportError(error, "Failed to delete category.");
    }
  };

  const dropPaperOnCategory = async (categoryId: string) => {
    const paperIds = draggedPaperIds;
    setDraggedPaperIds(null);
    if (paperIds?.length) await movePapers(paperIds, categoryId);
  };

  /* ── Several papers at once (library multi-select) ─────────────── */

  const replacePapers = (updated: PaperRecord[]) => {
    const byId = new Map(updated.map((paper) => [paper.id, paper]));
    setPapers((current) => current.map((paper) => byId.get(paper.id) ?? paper));
  };

  const movePapers = async (paperIds: string[], categoryId: string): Promise<boolean> => {
    try {
      replacePapers(await api("updatePapersBulk", paperIds, { categoryId }));
      notify(`Moved ${pluralize(paperIds.length, "paper")} to ${categoryById.get(categoryId)?.name ?? "the category"}.`, "success");
      return true;
    } catch (error) {
      reportError(error, paperIds.length === 1 ? "Failed to move paper." : "Failed to move papers.");
      return false;
    }
  };

  const setReadingListMany = async (paperIds: string[], value: boolean): Promise<boolean> => {
    try {
      replacePapers(await api("updatePapersBulk", paperIds, { readingList: value }));
      notify(`${value ? "Added" : "Removed"} ${pluralize(paperIds.length, "paper")} ${value ? "to" : "from"} the reading list.`, "success");
      return true;
    } catch (error) {
      reportError(error, "Failed to update the reading list.");
      return false;
    }
  };

  const deletePapers = async (paperIds: string[]): Promise<boolean> => {
    if (paperIds.length === 1) {
      const paper = papers.find((entry) => entry.id === paperIds[0]);
      if (!paper) return false;
      return deletePaper(paper);
    }
    const ok = await confirm({
      title: `Delete ${paperIds.length} papers?`,
      message: `These ${paperIds.length} papers, their saved PDFs and their highlights will be removed from your library. This can't be undone.`,
      confirmLabel: `Delete ${paperIds.length} papers`
    });
    if (!ok) return false;
    try {
      await api("deletePapers", paperIds);
      if (readerPaperId && paperIds.includes(readerPaperId)) {
        setReaderPaperId(null);
        if (view === "reader") setView("library");
      }
      setAssistantIds((current) => current.filter((id) => !paperIds.includes(id)));
      await refreshPapers();
      void refreshWorkspace();
      notify(`Deleted ${pluralize(paperIds.length, "paper")}.`);
      return true;
    } catch (error) {
      reportError(error, "Failed to delete papers.");
      await refreshPapers();
      return false;
    }
  };

  /* ── Notebooks ─────────────────────────────────────────────────── */

  const writeNote = useCallback(
    async (folder: string, fileName: string, content: string) => {
      setNoteSaveState("saving");
      try {
        await api("saveNoteContent", folder, fileName, content);
        if (pendingNote.current?.content === content) pendingNote.current = null;
        setNoteSaveState(pendingNote.current ? "dirty" : "saved");
        api("getNoteLinkGraph", folder, fileName).then(setNoteLinkGraph).catch(() => undefined);
      } catch (error) {
        setNoteSaveState("dirty");
        reportError(error, "Failed to save note.");
      }
    },
    [reportError]
  );

  const flushNote = useCallback(async () => {
    if (noteTimer.current) clearTimeout(noteTimer.current);
    noteTimer.current = null;
    const pending = pendingNote.current;
    if (pending) await writeNote(pending.folder, pending.fileName, pending.content);
  }, [writeNote]);

  const selectNote = useCallback(
    (folder: string, fileName: string) => {
      void flushNote();
      setSelectedFolder(folder);
      setSelectedNote(fileName);
    },
    [flushNote]
  );

  const openNote = useCallback(
    (folder: string, fileName: string) => {
      selectNote(folder, fileName);
      setView("notebooks");
    },
    [selectNote]
  );

  useEffect(() => {
    if (!selectedFolder || !selectedNote) {
      setNoteContent("");
      setNoteLinkGraph({ links: [], backlinks: [] });
      return;
    }
    let cancelled = false;
    setNoteSaveState("saved");
    Promise.all([api("getNoteContent", selectedFolder, selectedNote), api("getNoteLinkGraph", selectedFolder, selectedNote)])
      .then(([content, graph]) => {
        if (cancelled) return;
        setNoteContent(content);
        setNoteLinkGraph(graph);
      })
      .catch((error) => !cancelled && reportError(error, "Failed to open note."));
    return () => {
      cancelled = true;
    };
  }, [selectedFolder, selectedNote, reportError]);

  // Pick a note to show the first time Notebooks opens.
  useEffect(() => {
    if (view !== "notebooks" || selectedNote || noteRefs.length === 0) return;
    const first = noteRefs.find((ref) => ref.folder === selectedFolder) ?? noteRefs[0];
    selectNote(first.folder, first.fileName);
  }, [view, selectedNote, selectedFolder, noteRefs, selectNote]);

  const changeNote = (content: string) => {
    setNoteContent(content);
    setNoteSaveState("dirty");
    pendingNote.current = { folder: selectedFolder, fileName: selectedNote, content };
    if (noteTimer.current) clearTimeout(noteTimer.current);
    noteTimer.current = setTimeout(() => void flushNote(), 1000);
  };

  const createFolder = async () => {
    const name = await askText({ title: "New notebook", label: "Name", confirmLabel: "Create" });
    if (!name) return;
    try {
      await api("createNoteFolder", name);
      await refreshNotes();
      setSelectedFolder(name);
      setSelectedNote("");
    } catch (error) {
      reportError(error, "Failed to create notebook.");
    }
  };

  const renameFolder = async (folder: string) => {
    const name = await askText({ title: "Rename notebook", label: "Name", defaultValue: folder, confirmLabel: "Rename" });
    if (!name || name === folder) return;
    try {
      await flushNote();
      await api("renameNoteFolder", folder, name);
      await refreshNotes();
      if (selectedFolder === folder) setSelectedFolder(name);
    } catch (error) {
      reportError(error, "Failed to rename notebook.");
    }
  };

  const deleteFolder = async (folder: string) => {
    const count = noteRefs.filter((ref) => ref.folder === folder).length;
    const ok = await confirm({
      title: "Delete notebook?",
      message: `“${folder}” and its ${count} ${count === 1 ? "note" : "notes"} will be deleted from disk.`,
      confirmLabel: "Delete notebook"
    });
    if (!ok) return;
    try {
      if (pendingNote.current?.folder === folder) pendingNote.current = null;
      await api("deleteNoteFolder", folder);
      await refreshNotes();
      if (selectedFolder === folder) {
        setSelectedFolder("");
        setSelectedNote("");
      }
    } catch (error) {
      reportError(error, "Failed to delete notebook.");
    }
  };

  const createNote = async (folder: string) => {
    const title = await askText({ title: `New note in ${folder}`, label: "Title", confirmLabel: "Create" });
    if (!title) return;
    try {
      const files = await api("createNoteFile", folder, title);
      await refreshNotes();
      const created = files.find((file) => file === toNoteFileName(title));
      if (created) openNote(folder, created);
    } catch (error) {
      reportError(error, "Failed to create note.");
    }
  };

  const renameNote = async (folder: string, fileName: string) => {
    const name = await askText({ title: "Rename note", label: "Title", defaultValue: stripMd(fileName), confirmLabel: "Rename" });
    if (!name || name === stripMd(fileName)) return;
    try {
      await flushNote();
      const files = await api("renameNoteFile", folder, fileName, name);
      await refreshNotes();
      const renamed = files.find((file) => file === toNoteFileName(name));
      if (selectedFolder === folder && selectedNote === fileName && renamed) setSelectedNote(renamed);
    } catch (error) {
      reportError(error, "Failed to rename note.");
    }
  };

  const deleteNote = async (folder: string, fileName: string) => {
    const ok = await confirm({ title: "Delete note?", message: `“${stripMd(fileName)}” will be deleted from disk.`, confirmLabel: "Delete note" });
    if (!ok) return;
    try {
      if (pendingNote.current?.fileName === fileName && pendingNote.current.folder === folder) pendingNote.current = null;
      await api("deleteNoteFile", folder, fileName);
      await refreshNotes();
      if (selectedFolder === folder && selectedNote === fileName) setSelectedNote("");
    } catch (error) {
      reportError(error, "Failed to delete note.");
    }
  };

  /* ── Search ────────────────────────────────────────────────────── */

  const runLibrarySearch = useCallback(
    async (mode: LibrarySearchMode, query: string, savedSearchId?: string) => {
      if (!query.trim()) return;
      setSearchMode(mode);
      setSearchQuery(query);
      setView("search");
      setSearchBusy(true);
      try {
        setSearchResults(await api("searchLibrary", query.trim(), mode === "semantic" ? "semantic" : "fulltext"));
        setSearchHasRun(true);
        if (savedSearchId) setSavedSearches(await api("refreshSavedSearch", savedSearchId));
      } catch (error) {
        reportError(error, "Search failed.");
      } finally {
        setSearchBusy(false);
      }
    },
    [reportError]
  );

  const saveCurrentSearch = async () => {
    if (!searchQuery.trim()) return;
    const name = await askText({ title: "Save search", label: "Name", defaultValue: searchQuery.trim(), confirmLabel: "Save" });
    if (!name) return;
    try {
      setSavedSearches(await api("createSavedSearch", name, searchQuery.trim(), searchMode));
      notify("Search saved.", "success");
    } catch (error) {
      reportError(error, "Failed to save search.");
    }
  };

  const runSavedSearch = (savedSearchId: string) => {
    const saved = savedSearches.find((entry) => entry.id === savedSearchId);
    if (!saved) return;
    if (saved.mode === "library" || saved.mode === "semantic") {
      void runLibrarySearch(saved.mode, saved.query, saved.id);
      return;
    }
    setDiscoverRequest({ kind: saved.mode === "scholarly" ? "search" : "topic", value: saved.query, nonce: Date.now() });
    setView("discover");
    void api("refreshSavedSearch", saved.id).then(setSavedSearches).catch(() => undefined);
  };

  const deleteSavedSearch = async (savedSearchId: string) => {
    try {
      setSavedSearches(await api("deleteSavedSearch", savedSearchId));
    } catch (error) {
      reportError(error, "Failed to delete saved search.");
    }
  };

  const followTopic = async (topic: string) => {
    try {
      setSavedSearches(await api("createSavedSearch", topic, topic, "discovery"));
      notify(`Following “${topic}”.`, "success");
    } catch (error) {
      reportError(error, "Failed to follow topic.");
    }
  };

  const addDiscoveredPaper = async (paper: DiscoverPaper) => {
    if (!paper.importId) return false;
    return Boolean(await importIdentifier(paper.importId, { open: false }));
  };

  // Topics that drive Discover's "Latest for you": followed topics first, then categories.
  const topicsForYou = useMemo(() => {
    const followed = savedSearches.filter((entry) => entry.mode === "discovery").map((entry) => entry.query);
    const fromCategories = sortedCategories.filter((category) => category.id !== "uncategorized").map((category) => category.name);
    const seen = new Set<string>();
    return [...followed, ...fromCategories]
      .filter((topic) => {
        const key = topic.toLowerCase();
        if (seen.has(key)) return false;
        seen.add(key);
        return true;
      })
      .slice(0, 6);
  }, [savedSearches, sortedCategories]);

  /* ── AI ────────────────────────────────────────────────────────── */

  const sendChat = useCallback(
    async (key: string, paperIds: string[], question: string) => {
      const id = `turn-${++turnCounter}`;
      const apiKey = aiSettings.keys[aiSettings.provider].trim();
      const turn: ChatTurn = { id, question, paperIds, status: "pending" };
      setChats((current) => ({ ...current, [key]: [...(current[key] ?? []), turn] }));

      const finish = (patch: Partial<ChatTurn>) =>
        setChats((current) => ({
          ...current,
          [key]: (current[key] ?? []).map((entry) => (entry.id === id ? { ...entry, ...patch } : entry))
        }));

      if (!apiKey) {
        finish({
          status: "error",
          error: `Add your ${getProviderLabel(aiSettings.provider)} API key in Settings → AI models to ask questions.`
        });
        setSettings({ open: true, tab: "ai" });
        return;
      }

      try {
        const options = { provider: aiSettings.provider, model: getSelectedModel(aiSettings), apiKey };
        const answer: AIAnswer =
          paperIds.length > 1
            ? await api("askAIMulti", paperIds, question, options)
            : await api("askAI", paperIds[0], question, options);
        finish({ status: "done", answer });
      } catch (error) {
        finish({ status: "error", error: errorMessage(error, "The AI request failed.") });
      }
    },
    [aiSettings]
  );

  const askAboutSelection = (kind: SelectionAction, text: string) => {
    if (!readerPaperId) return;
    setReaderPanel("ai");
    void sendChat(`paper:${readerPaperId}`, [readerPaperId], selectionPrompt(kind, text));
  };

  const copyText = (text: string) =>
    void api("copyText", text)
      .then(() => notify("Copied to clipboard."))
      .catch((error) => reportError(error, "Copy failed."));

  /* ── Workspace actions ─────────────────────────────────────────── */

  const addWatchFolder = async () => {
    try {
      const folderPath = await api("pickFolder");
      if (!folderPath) return;
      setWatchFolders(await api("addWatchFolder", folderPath));
      await refreshPapers();
      notify("Watching folder for new PDFs.", "success");
    } catch (error) {
      reportError(error, "Failed to add watch folder.");
    }
  };

  const removeWatchFolder = async (watchFolderId: string) => {
    try {
      setWatchFolders(await api("removeWatchFolder", watchFolderId));
    } catch (error) {
      reportError(error, "Failed to remove watch folder.");
    }
  };

  const mergeDuplicates = async (canonicalId: string, duplicateIds: string[]) => {
    const ok = await confirm({
      title: "Merge duplicates?",
      message: `${duplicateIds.length} duplicate ${duplicateIds.length === 1 ? "record" : "records"} will be merged into the suggested paper and removed.`,
      confirmLabel: "Merge"
    });
    if (!ok) return;
    try {
      await api("mergeDuplicateGroup", canonicalId, duplicateIds);
      if (readerPaperId && duplicateIds.includes(readerPaperId)) setReaderPaperId(canonicalId);
      await refreshPapers();
      await refreshWorkspace();
      notify("Duplicates merged.", "success");
    } catch (error) {
      reportError(error, "Failed to merge duplicates.");
    }
  };

  const createBackup = async (passphrase?: string) => {
    try {
      const filePath = await api("createBackup", passphrase);
      if (filePath) notify(`Backup saved to ${filePath}`, "success");
    } catch (error) {
      reportError(error, "Failed to create backup.");
    }
  };

  const restoreBackup = async (passphrase?: string) => {
    const ok = await confirm({
      title: "Restore backup?",
      message: "Your current library and notes will be replaced by the backup's contents.",
      confirmLabel: "Choose backup…"
    });
    if (!ok) return;
    try {
      if (!(await api("restoreBackup", passphrase))) return;
      const [nextPapers, nextCategories] = await Promise.all([api("listPapers"), api("listCategories")]);
      setPapers(nextPapers);
      setCategories(nextCategories);
      setReaderPaperId(null);
      setSelectedFolder("");
      setSelectedNote("");
      await Promise.all([refreshNotes(), refreshWorkspace()]);
      setView("library");
      notify("Backup restored.", "success");
    } catch (error) {
      reportError(error, "Failed to restore backup.");
    }
  };

  /* ── Menu events & shortcuts ───────────────────────────────────── */

  const latest = useRef({ pickAndImport, flushNote, createNote, selectedFolder, noteFolders, refreshPapers, refreshWorkspace });
  latest.current = { pickAndImport, flushNote, createNote, selectedFolder, noteFolders, refreshPapers, refreshWorkspace };

  useEffect(() => {
    const unsubscribe = [
      onMenuEvent("menu:import-pdf", () => void latest.current.pickAndImport()),
      onMenuEvent("menu:navigate", (target) => {
        const mapped = typeof target === "string" ? MENU_VIEW_MAP[target] : undefined;
        if (mapped) setView(mapped);
      }),
      onMenuEvent("papers-updated", () => {
        void latest.current.refreshPapers().catch(() => undefined);
        void latest.current.refreshWorkspace();
      }),
      onMenuEvent("save-note", () => void latest.current.flushNote()),
      onMenuEvent("create-note", () => {
        const folder = latest.current.selectedFolder || latest.current.noteFolders[0];
        setView("notebooks");
        if (folder) void latest.current.createNote(folder);
      }),
      onMenuEvent("open-preferences", () => setSettings({ open: true, tab: "general" }))
    ];
    return () => unsubscribe.forEach((fn) => fn());
  }, []);

  useEffect(() => {
    const handleKey = (event: KeyboardEvent) => {
      const mod = event.metaKey || event.ctrlKey;
      if (mod && event.key.toLowerCase() === "k") {
        event.preventDefault();
        setView("search");
        requestAnimationFrame(() => searchInputRef.current?.focus());
        return;
      }
      if (mod && event.key === "\\") {
        event.preventDefault();
        setSidebarHidden((value) => !value);
        return;
      }
      if (isTypingTarget(event.target) || mod) return;
      if (event.key === "/" && view === "library") {
        event.preventDefault();
        filterInputRef.current?.focus();
      }
    };
    window.addEventListener("keydown", handleKey);
    return () => window.removeEventListener("keydown", handleKey);
  }, [view]);

  /* ── File drag & drop (only for files from Finder, not paper cards) ─ */

  const isFileDrag = (event: React.DragEvent) => Array.from(event.dataTransfer.types).includes("Files");

  const dropHandlers = {
    onDragEnter: (event: React.DragEvent) => {
      if (!isFileDrag(event)) return;
      event.preventDefault();
      fileDragDepth.current += 1;
      setFileDragActive(true);
    },
    onDragOver: (event: React.DragEvent) => {
      if (isFileDrag(event)) event.preventDefault();
    },
    onDragLeave: (event: React.DragEvent) => {
      if (!isFileDrag(event)) return;
      fileDragDepth.current = Math.max(0, fileDragDepth.current - 1);
      if (fileDragDepth.current === 0) setFileDragActive(false);
    },
    onDrop: (event: React.DragEvent) => {
      if (!isFileDrag(event)) return;
      event.preventDefault();
      fileDragDepth.current = 0;
      setFileDragActive(false);
      const fromFiles = Array.from(event.dataTransfer.files)
        .map((file) => (file as File & { path?: string }).path)
        .filter((value): value is string => Boolean(value));
      const fromUris = event.dataTransfer
        .getData("text/uri-list")
        .split(/\r?\n/)
        .map((line) => line.trim())
        .filter((line) => line.startsWith("file://"))
        .map((uri) => decodeURI(uri.replace(/^file:\/\//, "")));
      void importFiles([...fromFiles, ...fromUris]);
    }
  };

  /* ── Title bar ─────────────────────────────────────────────────── */

  const crumbs = (() => {
    const library = (
      <button className="crumb" onClick={() => selectScope({ kind: "all" })}>
        My Library
      </button>
    );
    const sep = <IconChevronRight size={11} className="crumb-sep" />;
    if (view === "reader" && readerPaper) {
      const category = categoryById.get(readerPaper.categoryId);
      return (
        <>
          {library}
          {sep}
          {category && (
            <>
              <button className="crumb" onClick={() => selectScope({ kind: "category", id: category.id })}>
                <span className="category-dot" style={{ background: category.color, width: 9, height: 9, margin: 0 }} />
                {category.name}
              </button>
              {sep}
            </>
          )}
          <span className="crumb current" title={readerPaper.title}>{readerPaper.title}</span>
        </>
      );
    }
    if (view === "library") {
      const label =
        scope.kind === "all" ? "All papers" : scope.kind === "recent" ? "Recent" : scope.kind === "reading" ? "Reading list" : scopeCategory?.name;
      return (
        <>
          {library}
          {sep}
          <span className="crumb current">
            {scopeCategory && <span className="category-dot" style={{ background: scopeCategory.color, width: 9, height: 9, margin: "0 7px 0 0", display: "inline-block" }} />}
            {label}
          </span>
        </>
      );
    }
    if (view === "notebooks" && selectedNote) {
      return (
        <>
          <span className="crumb">Notebooks</span>
          {sep}
          <span className="crumb">{selectedFolder}</span>
          {sep}
          <span className="crumb current">{stripMd(selectedNote)}</span>
        </>
      );
    }
    return <span className="crumb current">{VIEW_TITLES[view]}</span>;
  })();

  const panelButton = (panel: ReaderPanel, label: string, icon: ReactNode) => (
    <button
      className={`round-btn ${readerPanel === panel ? "active" : ""}`}
      title={label}
      aria-label={label}
      aria-pressed={readerPanel === panel}
      onClick={() => setReaderPanel((current) => (current === panel ? null : panel))}
    >
      {icon}
    </button>
  );

  const titlebarActions =
    view === "reader" && readerPaper ? (
      <>
        <button
          className={`round-btn ${readerPaper.readingList ? "active" : ""}`}
          title={readerPaper.readingList ? "Remove from reading list" : "Add to reading list"}
          onClick={() => void toggleReadingList(readerPaper)}
        >
          {readerPaper.readingList ? <IconBookmarkFilled size={14} /> : <IconBookmark size={14} />}
        </button>
        <Menu
          items={[
            { label: "Copy BibTeX", icon: <IconCopy size={14} />, onSelect: () => void copyCitation(readerPaper.id, "bibtex") },
            { label: "Copy RIS", icon: <IconCopy size={14} />, onSelect: () => void copyCitation(readerPaper.id, "ris") },
            { kind: "separator" },
            { label: "Save BibTeX file…", icon: <IconDownload size={14} />, onSelect: () => void saveCitation(readerPaper.id, "bibtex") },
            { label: "Save RIS file…", icon: <IconDownload size={14} />, onSelect: () => void saveCitation(readerPaper.id, "ris") }
          ]}
          trigger={({ toggle, open }) => (
            <button className={`round-btn ${open ? "active" : ""}`} title="Cite" aria-label="Cite" onClick={toggle}>
              <IconQuote size={14} />
            </button>
          )}
        />
        {readerPaper.link && (
          <button className="round-btn" title="Open source page" aria-label="Open source page" onClick={() => void handleOpenExternal(readerPaper.link!)}>
            <IconExternal size={14} />
          </button>
        )}
        <span className="titlebar-divider" />
        {panelButton("details", "Details", <IconInfo size={15} />)}
        {panelButton("highlights", "Highlights", <IconHighlighter size={14} />)}
        {panelButton("notes", "Notes", <IconPen size={14} />)}
        {panelButton("ai", "Ask AI", <IconSparkle size={14} />)}
      </>
    ) : (
      <>
        <button className="btn btn-outline-accent" onClick={() => setAddItemOpen(true)} disabled={busy}>
          <IconPlus size={14} /> Add item
        </button>
        <button
          className={`round-btn ${view === "search" ? "active" : ""}`}
          title="Search (⌘K)"
          aria-label="Search"
          onClick={() => {
            setView("search");
            requestAnimationFrame(() => searchInputRef.current?.focus());
          }}
        >
          <IconSearch size={14} />
        </button>
        <button className={`round-btn ${view === "assistant" ? "active" : ""}`} title="Assistant" aria-label="Assistant" onClick={() => setView("assistant")}>
          <IconSparkle size={14} />
        </button>
      </>
    );

  function handleOpenExternal(url: string) {
    return api("openExternal", url).catch((error) => reportError(error, "Could not open link."));
  }

  /* ── Render ────────────────────────────────────────────────────── */

  const reviewPaper = reviewQueue[0] ?? null;

  return (
    <div className={`app ${sidebarHidden ? "sidebar-hidden" : ""}`} {...dropHandlers}>
      <Sidebar
        view={view}
        scope={scope}
        totalCount={papers.length}
        readingCount={readingCount}
        categories={sortedCategories}
        categoryCounts={categoryCounts}
        isDraggingPaper={Boolean(draggedPaperIds?.length)}
        isDark={isDark}
        onNavigate={navigate}
        onSelectScope={selectScope}
        onNewCategory={() => setCategoryModal({ open: true, editingId: null })}
        onEditCategory={(categoryId) => setCategoryModal({ open: true, editingId: categoryId })}
        onDeleteCategory={(categoryId) => void deleteCategory(categoryId)}
        onDropPaper={(categoryId) => void dropPaperOnCategory(categoryId)}
        onToggleTheme={() => setTheme(isDark ? "light" : "dark")}
        onOpenSettings={() => setSettings({ open: true, tab: "general" })}
        onHide={() => setSidebarHidden(true)}
      />

      <main className="main">
        <header className="titlebar drag">
          {sidebarHidden && (
            <button className="icon-btn" title="Show sidebar (⌘\)" aria-label="Show sidebar" onClick={() => setSidebarHidden(false)}>
              <IconPanel />
            </button>
          )}
          <nav className="breadcrumb" aria-label="Breadcrumb">{crumbs}</nav>
          <div className="titlebar-actions">{titlebarActions}</div>
        </header>

        {view === "library" &&
          (loaded ? (
            <LibraryView
              scope={scope}
              papers={papers}
              categories={sortedCategories}
              actions={paperActions}
              onAddItem={() => setAddItemOpen(true)}
              onEditCategory={(categoryId) => setCategoryModal({ open: true, editingId: categoryId })}
              onDragPaper={setDraggedPaperIds}
              bulk={{ move: movePapers, setReadingList: setReadingListMany, remove: deletePapers }}
              filterInputRef={filterInputRef}
            />
          ) : (
            <div className="view" />
          ))}

        {view === "reader" &&
          (readerPaper ? (
            <ReaderView
              paper={readerPaper}
              categories={sortedCategories}
              panel={readerPanel}
              setPanel={setReaderPanel}
              chatTurns={chats[`paper:${readerPaper.id}`] ?? []}
              modelLabel={modelLabel}
              onSendChat={(question) => void sendChat(`paper:${readerPaper.id}`, [readerPaper.id], question)}
              onSaveDetails={saveDetails}
              onDelete={(paper) => void deletePaper(paper)}
              onPageChange={handlePageChange}
              onAskAboutSelection={askAboutSelection}
              onOpenSettings={() => setSettings({ open: true, tab: "ai" })}
              onOpenExternal={(url) => void handleOpenExternal(url)}
              onOpenPaper={(paperId) => openPaper(paperId)}
              onOpenNote={openNote}
              onNotesChanged={() => void refreshNotes()}
              onCopy={copyText}
              onError={(message) => notify(message, "error")}
              onPaperUpdated={(updated) => {
                replacePaper(updated);
                notify(`Added the PDF for “${updated.title}”.`, "success");
              }}
              renderNoteLinks={renderNoteLinks}
            />
          ) : (
            <div className="fill-center">
              <button className="btn btn-secondary" onClick={() => setView("library")}>
                Back to library
              </button>
            </div>
          ))}

        {view === "notebooks" && (
          <NotebooksView
            folders={noteFolders}
            noteRefs={noteRefs}
            selectedFolder={selectedFolder}
            selectedNote={selectedNote}
            content={noteContent}
            renderedContent={renderedNote}
            saveState={noteSaveState}
            linkGraph={noteLinkGraph}
            onSelectNote={selectNote}
            onCreateFolder={() => void createFolder()}
            onRenameFolder={(folder) => void renameFolder(folder)}
            onDeleteFolder={(folder) => void deleteFolder(folder)}
            onCreateNote={(folder) => void createNote(folder)}
            onRenameNote={(folder, fileName) => void renameNote(folder, fileName)}
            onDeleteNote={(folder, fileName) => void deleteNote(folder, fileName)}
            onChange={changeNote}
            onSaveNow={() => void flushNote()}
            onOpenPaper={(paperId) => openPaper(paperId)}
            onOpenNote={openNote}
            onOpenExternal={(url) => void handleOpenExternal(url)}
          />
        )}

        {view === "search" && (
          <SearchView
            mode={searchMode}
            setMode={(mode) => {
              setSearchMode(mode);
              if (searchQuery.trim()) void runLibrarySearch(mode, searchQuery);
            }}
            query={searchQuery}
            setQuery={setSearchQuery}
            busy={searchBusy}
            hasSearched={searchHasRun}
            results={searchResults}
            savedSearches={savedSearches}
            inputRef={searchInputRef}
            onRun={() => void runLibrarySearch(searchMode, searchQuery)}
            onSave={() => void saveCurrentSearch()}
            onRunSaved={runSavedSearch}
            onDeleteSaved={(id) => void deleteSavedSearch(id)}
            onOpenPaper={(paperId) => openPaper(paperId)}
            onOpenNote={openNote}
          />
        )}

        {view === "discover" && (
          <DiscoverView
            papers={papers}
            topicsForYou={topicsForYou}
            followed={savedSearches}
            openAlexKey={openAlexKey}
            request={discoverRequest}
            onFollow={(topic) => void followTopic(topic)}
            onUnfollow={(id) => void deleteSavedSearch(id)}
            onAddToLibrary={addDiscoveredPaper}
            onOpenExternal={(url) => void handleOpenExternal(url)}
            onOpenSettings={() => setSettings({ open: true, tab: "general" })}
          />
        )}

        {view === "explorer" && (
          <ExplorerView
            papers={papers}
            focusId={explorerFocusId}
            graph={citationGraph}
            loading={graphLoading}
            onFocus={(paperId) => void focusExplorer(paperId)}
            onRefresh={() => explorerFocusId && void focusExplorer(explorerFocusId)}
            onOpenPaper={(paperId) => openPaper(paperId)}
            onOpenExternal={(url) => void handleOpenExternal(url)}
          />
        )}

        {view === "assistant" && (
          <AssistantView
            papers={papers}
            selectedIds={assistantIds}
            setSelectedIds={setAssistantIds}
            turns={chats.assistant ?? []}
            modelLabel={modelLabel}
            onSend={(question) => void sendChat("assistant", assistantIds, question)}
            onClear={() => setChats((current) => ({ ...current, assistant: [] }))}
            onCopy={copyText}
            onOpenSettings={() => setSettings({ open: true, tab: "ai" })}
            onOpenPaper={(paperId) => openPaper(paperId)}
            onOpenExternal={(url) => void handleOpenExternal(url)}
          />
        )}
      </main>

      <AddItemModal
        isOpen={addItemOpen}
        onClose={() => setAddItemOpen(false)}
        busy={busy}
        targetCategory={scopeCategory}
        papers={papers}
        onPickFiles={() => void pickAndImport()}
        onImportOne={async (value) => Boolean(await importIdentifier(value))}
        onImportMany={importIdentifiers}
      />
      <ImportReviewModal
        paper={reviewPaper}
        categories={sortedCategories}
        remaining={Math.max(0, reviewQueue.length - 1)}
        busy={busy}
        onSave={(paper, form) => void saveReview(paper, form)}
        onSkip={() => setReviewQueue((current) => current.slice(1))}
      />
      <CategoryModal
        isOpen={categoryModal.open}
        category={categoryModal.editingId ? categoryById.get(categoryModal.editingId) ?? null : null}
        suggestedColor={CATEGORY_COLOR_PALETTE[categories.length % CATEGORY_COLOR_PALETTE.length]}
        onClose={() => setCategoryModal({ open: false, editingId: null })}
        onSave={(name, color) => void saveCategory(name, color)}
      />
      <SettingsModal
        isOpen={settings.open}
        tab={settings.tab}
        setTab={(tab) => setSettings((current) => ({ ...current, tab }))}
        onClose={() => setSettings((current) => ({ ...current, open: false }))}
        theme={theme}
        setTheme={setTheme}
        openAlexKey={openAlexKey}
        setOpenAlexKey={setOpenAlexKey}
        onOpenExternal={(url) => void handleOpenExternal(url)}
        ai={aiSettings}
        setAI={setAiSettings}
        watchFolders={watchFolders}
        onAddWatchFolder={() => void addWatchFolder()}
        onRemoveWatchFolder={(id) => void removeWatchFolder(id)}
        duplicates={duplicates}
        onMergeDuplicate={(canonicalId, duplicateIds) => void mergeDuplicates(canonicalId, duplicateIds)}
        onCreateBackup={(passphrase) => void createBackup(passphrase)}
        onRestoreBackup={(passphrase) => void restoreBackup(passphrase)}
      />
      <PromptModal
        request={promptRequest}
        onResolve={(value) => {
          setPromptRequest(null);
          promptResolver.current?.(value);
          promptResolver.current = null;
        }}
      />
      <ConfirmModal
        request={confirmRequest}
        onResolve={(ok) => {
          setConfirmRequest(null);
          confirmResolver.current?.(ok);
          confirmResolver.current = null;
        }}
      />

      <Toast toast={toast} onDismiss={() => setToast(null)} />

      {fileDragActive && (
        <div className="drop-overlay">
          <IconUpload size={28} />
          <strong>Drop PDFs to add them</strong>
          <span>{scopeCategory ? `They'll be filed in ${scopeCategory.name}.` : "They'll go to Uncategorized."}</span>
        </div>
      )}
    </div>
  );
}
