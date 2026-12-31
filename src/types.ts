export type Category = {
  id: string;
  name: string;
  color: string;
  createdAt: string;
};

export type PaperRecord = {
  id: string;
  sourcePath: string;
  localPath: string;
  pdfUrl: string;
  sourceType?: "pdf" | "doi" | "arxiv" | "url" | "metadata";
  externalUrl?: string;
  externalPdfUrl?: string;
  title: string;
  authors: string[];
  link?: string;
  doi?: string;
  isbn?: string;
  year?: number;
  abstract?: string;
  publisher?: string;
  catalogue?: string;
  issue?: string;
  pages?: string;
  series?: string;
  citationBibtex?: string;
  summary?: string;
  referenceEstimate: number;
  importedAt: string;
  categoryId: string;
  views: number;
  timeSpentSeconds: number;
  lastOpenedAt?: string;
  readingProgress: number;
  readingList?: boolean;
};

export type LibrarySearchMode = "fulltext" | "semantic";

export type LibrarySearchResult = {
  id: string;
  kind: "paper" | "note";
  title: string;
  subtitle: string;
  snippet: string;
  score: number;
  matchedFields: string[];
  paperId?: string;
  folder?: string;
  fileName?: string;
};

export type DuplicateGroup = {
  id: string;
  reason: "doi" | "title-hash";
  confidence: "high" | "medium";
  paperIds: string[];
  canonicalPaperId: string;
  suggestion: {
    title: string;
    authors: string[];
    doi?: string;
    year?: number;
    abstract?: string;
    link?: string;
    publisher?: string;
    catalogue?: string;
    citationBibtex?: string;
  };
  differingFields: string[];
};

export type ProjectTask = {
  id: string;
  title: string;
  completed: boolean;
  note?: string;
  dueAt?: string;
  linkedPaperIds: string[];
  createdAt: string;
};

export type ProjectRecord = {
  id: string;
  name: string;
  description?: string;
  color: string;
  paperIds: string[];
  noteLinks: Array<{
    folder: string;
    fileName: string;
  }>;
  tasks: ProjectTask[];
  createdAt: string;
  updatedAt: string;
};

export type SavedSearch = {
  id: string;
  name: string;
  query: string;
  mode: "library" | "semantic" | "scholarly" | "discovery";
  alertCount: number;
  lastRunAt?: string;
  lastResultIds: string[];
  createdAt: string;
};

export type WatchFolderRecord = {
  id: string;
  folderPath: string;
  active: boolean;
  importedCount: number;
  lastImportedAt?: string;
  createdAt: string;
};

export type CitationGraphNode = {
  id: string;
  label: string;
  year?: number;
  url?: string;
  paperId?: string;
  kind: "focus" | "library" | "reference" | "related";
};

export type CitationGraphEdge = {
  id: string;
  source: string;
  target: string;
  relation: "cites" | "related";
};

export type CitationGraph = {
  focusPaperId: string;
  nodes: CitationGraphNode[];
  edges: CitationGraphEdge[];
  clusters: string[];
  relatedPaperIds: string[];
};

export type NoteResolvedLink = {
  id: string;
  label: string;
  targetType: "paper" | "note";
  paperId?: string;
  folder?: string;
  fileName?: string;
};

export type NoteLinkGraph = {
  links: NoteResolvedLink[];
  backlinks: Array<{
    id: string;
    label: string;
    folder: string;
    fileName: string;
  }>;
};

export type SavedHighlight = {
  id: string;
  content: unknown;
  position: unknown;
  comment?: {
    text?: string;
    emoji?: string;
  };
  createdAt: string;
};

export type ScholarlyResult = {
  id: string;
  title: string;
  authors: string[];
  year?: number;
  source: "OpenAlex" | "Crossref";
  url?: string;
  abstract?: string;
  citationCount?: number;
};

export type DiscoveryItem = {
  id: string;
  title: string;
  authors: string[];
  year?: number;
  topic: string;
  source: "OpenAlex";
  url?: string;
  abstract?: string;
  citationCount?: number;
};

export type DiscoverSource = "arxiv" | "pubmed" | "openalex" | "crossref";

export type DiscoverPaper = {
  id: string;
  source: "arXiv" | "PubMed" | "OpenAlex" | "Crossref";
  title: string;
  authors: string[];
  date?: string;
  year?: number;
  venue?: string;
  abstract?: string;
  url?: string;
  pdfUrl?: string;
  doi?: string;
  arxivId?: string;
  pmid?: string;
  citationCount?: number;
  importId?: string;
  topic?: string;
};

export type DiscoverAuthor = {
  id: string;
  source: "OpenAlex" | "ORCID";
  name: string;
  affiliations: string[];
  orcid?: string;
  openAlexId?: string;
  worksCount?: number;
  citedByCount?: number;
  topics: string[];
};

export type DiscoverJournal = {
  id: string;
  name: string;
  publisher?: string;
  issn?: string;
  type?: string;
  worksCount?: number;
  citedByCount?: number;
  homepage?: string;
};

export type DiscoverError = { source: string; message: string };

export type DiscoverSearchRequest = {
  query: string;
  scope: "papers" | "authors" | "journals";
  sources?: DiscoverSource[];
  sort?: "relevance" | "recent";
  sinceDays?: number;
  openAlexKey?: string;
};

export type DiscoverSearchResponse = {
  papers: DiscoverPaper[];
  authors: DiscoverAuthor[];
  journals: DiscoverJournal[];
  errors: DiscoverError[];
};

export type DiscoverPapersResponse = { papers: DiscoverPaper[]; errors: DiscoverError[] };

export type AIAnswer = {
  answer: string;
  usedModel: string;
  contextSnippet: string;
  paperIds?: string[];
};

export type AIProvider = "openai" | "anthropic" | "gemini";

export type AIModelOption = { id: string; label: string };

export type LibraryLocation = {
  root: string;
  displayRoot: string;
  papersDir: string;
  notesDir: string;
  storePath: string;
  pdfCount: number;
  pdfBytes: number;
  /** Papers in the library, with or without a PDF. */
  paperRecords: number;
  /** Categories other than Uncategorized. */
  categoryCount: number;
  /** Highlights and sticky notes across all papers. */
  highlightCount: number;
  /** Markdown notes in notebooks/. */
  noteFiles: number;
};

export type ResetLibraryResult = {
  /** Name of the folder placed in the Trash, or null if there was nothing to delete. */
  trashedFolder: string | null;
  itemCount: number;
};

export type AskAIOptions = {
  provider?: AIProvider;
  model?: string;
  apiKey?: string;
};

export type PaperPatch = {
  title?: string;
  authors?: string[];
  link?: string;
  externalUrl?: string;
  externalPdfUrl?: string;
  sourceType?: PaperRecord["sourceType"];
  doi?: string;
  isbn?: string;
  year?: number;
  abstract?: string;
  publisher?: string;
  catalogue?: string;
  issue?: string;
  pages?: string;
  series?: string;
  citationBibtex?: string;
  summary?: string;
  readingList?: boolean;
};

declare global {
  interface Window {
    researchAPI: {
      listPapers: () => Promise<PaperRecord[]>;
      getPaperPdfData: (paperId: string) => Promise<Uint8Array | null>;
      importPdf: (sourcePath: string) => Promise<PaperRecord>;
      findPdf: (paperId: string) => Promise<PaperRecord>;
      attachPdf: (paperId: string) => Promise<PaperRecord | null>;
      updatePaper: (paperId: string, patch: PaperPatch) => Promise<PaperRecord>;
      deletePaper: (paperId: string) => Promise<void>;
      deletePapers: (paperIds: string[]) => Promise<number>;
      updatePapersBulk: (paperIds: string[], patch: { categoryId?: string; readingList?: boolean }) => Promise<PaperRecord[]>;
      pickPdfs: () => Promise<string[]>;

      listHighlights: (paperId: string) => Promise<SavedHighlight[]>;
      addHighlight: (paperId: string, highlight: SavedHighlight) => Promise<SavedHighlight[]>;
      deleteHighlight: (paperId: string, highlightId: string) => Promise<SavedHighlight[]>;

      searchScholarly: (query: string) => Promise<ScholarlyResult[]>;
      discoveryFeed: (topic: string) => Promise<DiscoveryItem[]>;
      askAI: (paperId: string, question: string, options?: AskAIOptions) => Promise<AIAnswer>;
      askAIMulti: (paperIds: string[], question: string, options?: AskAIOptions) => Promise<AIAnswer>;
      listAIModels: (provider: AIProvider, apiKey: string) => Promise<AIModelOption[]>;
      getLibraryLocation: () => Promise<LibraryLocation>;
      revealLibrary: (which?: "root" | "papers" | "notes") => Promise<void>;
      resetLibrary: () => Promise<ResetLibraryResult>;
      searchLibrary: (query: string, mode?: LibrarySearchMode) => Promise<LibrarySearchResult[]>;
      listDuplicateGroups: () => Promise<DuplicateGroup[]>;
      mergeDuplicateGroup: (
        canonicalPaperId: string,
        duplicatePaperIds: string[],
        patch?: PaperPatch
      ) => Promise<PaperRecord>;
      listProjects: () => Promise<ProjectRecord[]>;
      createProject: (name: string, description?: string) => Promise<ProjectRecord[]>;
      updateProject: (projectId: string, patch: Partial<ProjectRecord>) => Promise<ProjectRecord[]>;
      deleteProject: (projectId: string) => Promise<ProjectRecord[]>;
      addPaperToProject: (projectId: string, paperId: string) => Promise<ProjectRecord[]>;
      removePaperFromProject: (projectId: string, paperId: string) => Promise<ProjectRecord[]>;
      addNoteToProject: (projectId: string, folder: string, fileName: string) => Promise<ProjectRecord[]>;
      removeNoteFromProject: (projectId: string, folder: string, fileName: string) => Promise<ProjectRecord[]>;
      createProjectTask: (
        projectId: string,
        title: string,
        linkedPaperIds?: string[],
        dueAt?: string
      ) => Promise<ProjectRecord[]>;
      updateProjectTask: (
        projectId: string,
        taskId: string,
        patch: Partial<ProjectTask>
      ) => Promise<ProjectRecord[]>;
      deleteProjectTask: (projectId: string, taskId: string) => Promise<ProjectRecord[]>;
      listSavedSearches: () => Promise<SavedSearch[]>;
      createSavedSearch: (name: string, query: string, mode: SavedSearch["mode"]) => Promise<SavedSearch[]>;
      refreshSavedSearch: (savedSearchId: string) => Promise<SavedSearch[]>;
      deleteSavedSearch: (savedSearchId: string) => Promise<SavedSearch[]>;
      listWatchFolders: () => Promise<WatchFolderRecord[]>;
      addWatchFolder: (folderPath: string) => Promise<WatchFolderRecord[]>;
      removeWatchFolder: (watchFolderId: string) => Promise<WatchFolderRecord[]>;
      pickFolder: () => Promise<string | null>;
      importIdentifier: (input: string) => Promise<PaperRecord>;
      batchImportIdentifiers: (inputs: string[]) => Promise<Array<{
        success: boolean;
        identifier: string;
        paper?: PaperRecord;
        error?: string;
      }>>;
      exportCitations: (paperIds: string[], format: "bibtex" | "ris") => Promise<string>;
      saveCitationsToFile: (paperIds: string[], format: "bibtex" | "ris") => Promise<string | null>;
      copyText: (text: string) => Promise<void>;
      createBackup: (passphrase?: string) => Promise<string | null>;
      restoreBackup: (passphrase?: string) => Promise<boolean>;
      getCitationGraph: (paperId: string) => Promise<CitationGraph>;
      discoverSearch: (request: DiscoverSearchRequest) => Promise<DiscoverSearchResponse>;
      discoverLatest: (request: {
        topics: string[];
        sources?: DiscoverSource[];
        sinceDays?: number;
        openAlexKey?: string;
      }) => Promise<DiscoverPapersResponse>;
      discoverWorks: (request: {
        kind: "author" | "journal";
        openAlexId?: string;
        orcid?: string;
        openAlexKey?: string;
      }) => Promise<DiscoverPapersResponse>;
      checkOpenAlexKey: (key: string) => Promise<{ ok: boolean; message: string }>;
      getNoteLinkGraph: (folder: string, fileName: string) => Promise<NoteLinkGraph>;

      listNoteFolders: () => Promise<string[]>;
      createNoteFolder: (name: string) => Promise<string[]>;
      renameNoteFolder: (oldName: string, newName: string) => Promise<string[]>;
      deleteNoteFolder: (name: string) => Promise<string[]>;
      listNoteFiles: (folder: string) => Promise<string[]>;
      createNoteFile: (folder: string, title: string) => Promise<string[]>;
      renameNoteFile: (folder: string, oldName: string, newName: string) => Promise<string[]>;
      deleteNoteFile: (folder: string, fileName: string) => Promise<string[]>;
      getNoteContent: (folder: string, fileName: string) => Promise<string>;
      saveNoteContent: (folder: string, fileName: string, content: string) => Promise<void>;

      listCategories: () => Promise<Category[]>;
      createCategory: (name: string, color: string) => Promise<Category[]>;
      updateCategory: (categoryId: string, name: string, color: string) => Promise<Category[]>;
      deleteCategory: (categoryId: string) => Promise<Category[]>;
      movePaperToCategory: (paperId: string, categoryId: string) => Promise<PaperRecord>;
      updatePaperProgress: (paperId: string, progress: {
        views?: number;
        timeSpentSeconds?: number;
        readingProgress?: number;
        lastOpenedAt?: string;
      }) => Promise<PaperRecord | null>;

      getUpdateStatus: () => Promise<string>;
      openExternal: (url: string) => Promise<void>;
      onMenuEvent: (channel: string, callback: (...args: unknown[]) => void) => () => void;
    };
  }
}

export {};
