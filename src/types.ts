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

export type AIAnswer = {
  answer: string;
  usedModel: string;
  contextSnippet: string;
};

export type AIProvider = "openai" | "anthropic" | "gemini" | "xai" | "deepseek";

export type AskAIOptions = {
  provider?: AIProvider;
  model?: string;
  apiKey?: string;
};

export type PaperPatch = {
  title?: string;
  authors?: string[];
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
};

declare global {
  interface Window {
    researchAPI: {
      listPapers: () => Promise<PaperRecord[]>;
      getPaperPdfData: (paperId: string) => Promise<Uint8Array | null>;
      importPdf: (sourcePath: string) => Promise<PaperRecord>;
      updatePaper: (paperId: string, patch: PaperPatch) => Promise<PaperRecord>;
      deletePaper: (paperId: string) => Promise<void>;
      pickPdfs: () => Promise<string[]>;

      listHighlights: (paperId: string) => Promise<SavedHighlight[]>;
      addHighlight: (paperId: string, highlight: SavedHighlight) => Promise<SavedHighlight[]>;
      deleteHighlight: (paperId: string, highlightId: string) => Promise<SavedHighlight[]>;

      searchScholarly: (query: string) => Promise<ScholarlyResult[]>;
      discoveryFeed: (topic: string) => Promise<DiscoveryItem[]>;
      askAI: (paperId: string, question: string, options?: AskAIOptions) => Promise<AIAnswer>;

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
