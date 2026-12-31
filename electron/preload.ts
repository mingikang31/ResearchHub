import { contextBridge, ipcRenderer } from "electron";

type HighlightPayload = {
  id: string;
  content: unknown;
  position: unknown;
  comment?: {
    text?: string;
    emoji?: string;
  };
  createdAt: string;
};

const IPC_BRIDGE_HINT =
  "Electron IPC bridge is unavailable. This usually means the preload script or built Electron bundle is out of sync. Rebuild the app and restart it.";

function normalizeBridgeError(channel: string, error: unknown): Error {
  if (error instanceof Error && error.message.includes("sendWithPromise")) {
    return new Error(`Failed to call Electron IPC channel "${channel}". ${IPC_BRIDGE_HINT}`);
  }

  if (error instanceof Error) {
    return error;
  }

  return new Error(`Failed to call Electron IPC channel "${channel}". ${IPC_BRIDGE_HINT}`);
}

function safeInvoke<T>(channel: string, ...args: unknown[]): Promise<T> {
  if (!ipcRenderer || typeof ipcRenderer.invoke !== "function") {
    return Promise.reject(
      new Error(`IPC renderer not available for channel "${channel}". ${IPC_BRIDGE_HINT}`)
    );
  }

  try {
    return (ipcRenderer.invoke(channel, ...args) as Promise<T>).catch((error) => {
      console.error(`IPC invoke failed for "${channel}":`, error);
      throw normalizeBridgeError(channel, error);
    });
  } catch (error) {
    console.error(`IPC invoke exception for "${channel}":`, error);
    return Promise.reject(normalizeBridgeError(channel, error));
  }
}

function safeSubscribe(channel: string, callback: (...args: unknown[]) => void): () => void {
  if (!ipcRenderer || typeof ipcRenderer.on !== "function") {
    console.error(`IPC renderer not available for channel "${channel}". ${IPC_BRIDGE_HINT}`);
    return () => undefined;
  }

  try {
    const listener = (_event: unknown, ...args: unknown[]) => callback(...args);
    ipcRenderer.on(channel, listener);
    return () => {
      try {
        ipcRenderer.removeListener(channel, listener);
      } catch {
        // Ignore teardown failures when the bridge is already gone.
      }
    };
  } catch (error) {
    console.error(normalizeBridgeError(channel, error));
    return () => undefined;
  }
}

// Log that preload is initializing
console.log("[Preload] Initializing ResearchHub IPC bridge...");

// Verify ipcRenderer is available
if (!ipcRenderer) {
  console.error("[Preload] CRITICAL: ipcRenderer is not available!");
} else {
  console.log("[Preload] ipcRenderer is available");
}

// Verify contextBridge is available
if (!contextBridge || typeof contextBridge.exposeInMainWorld !== "function") {
  console.error("[Preload] CRITICAL: contextBridge is not available!");
  throw new Error("contextBridge is not available in preload script");
}

contextBridge.exposeInMainWorld("researchAPI", {
  listPapers: () => safeInvoke("research:list-papers"),
  getPaperPdfData: (paperId: string) => safeInvoke("research:get-paper-pdf-data", paperId),
  importPdf: (sourcePath: string) => safeInvoke("research:import-pdf", sourcePath),
  findPdf: (paperId: string) => safeInvoke("research:find-pdf", paperId),
  attachPdf: (paperId: string) => safeInvoke("research:attach-pdf", paperId),
  updatePaper: (paperId: string, patch: unknown) => safeInvoke("research:update-paper", paperId, patch),
  deletePaper: (paperId: string) => safeInvoke("research:delete-paper", paperId),
  deletePapers: (paperIds: string[]) => safeInvoke("research:delete-papers", paperIds),
  updatePapersBulk: (paperIds: string[], patch: { categoryId?: string; readingList?: boolean }) =>
    safeInvoke("research:update-papers-bulk", paperIds, patch),
  pickPdfs: () => safeInvoke("research:pick-pdfs"),
  listHighlights: (paperId: string) => safeInvoke("research:list-highlights", paperId),
  addHighlight: (paperId: string, highlight: HighlightPayload) =>
    safeInvoke("research:add-highlight", paperId, highlight),
  deleteHighlight: (paperId: string, highlightId: string) =>
    safeInvoke("research:delete-highlight", paperId, highlightId),
  searchScholarly: (query: string) => safeInvoke("research:search-scholarly", query),
  discoveryFeed: (topic: string) => safeInvoke("research:discovery-feed", topic),
  askAI: (paperId: string, question: string, options?: { provider?: string; model?: string; apiKey?: string }) =>
    safeInvoke("research:ask-ai", paperId, question, options),
  askAIMulti: (paperIds: string[], question: string, options?: { provider?: string; model?: string; apiKey?: string }) =>
    safeInvoke("research:ask-ai-multi", paperIds, question, options),
  listAIModels: (provider: string, apiKey: string) => safeInvoke("research:list-ai-models", provider, apiKey),
  getLibraryLocation: () => safeInvoke("research:get-library-location"),
  revealLibrary: (which?: "root" | "papers" | "notes") => safeInvoke("research:reveal-library", which ?? "root"),
  resetLibrary: () => safeInvoke("research:reset-library"),
  searchLibrary: (query: string, mode: "fulltext" | "semantic" = "fulltext") =>
    safeInvoke("research:search-library", query, mode),
  listDuplicateGroups: () => safeInvoke("research:list-duplicate-groups"),
  mergeDuplicateGroup: (canonicalPaperId: string, duplicatePaperIds: string[], patch?: unknown) =>
    safeInvoke("research:merge-duplicate-group", canonicalPaperId, duplicatePaperIds, patch),
  listProjects: () => safeInvoke("research:list-projects"),
  createProject: (name: string, description?: string) =>
    safeInvoke("research:create-project", name, description),
  updateProject: (projectId: string, patch: unknown) =>
    safeInvoke("research:update-project", projectId, patch),
  deleteProject: (projectId: string) => safeInvoke("research:delete-project", projectId),
  addPaperToProject: (projectId: string, paperId: string) =>
    safeInvoke("research:add-paper-to-project", projectId, paperId),
  removePaperFromProject: (projectId: string, paperId: string) =>
    safeInvoke("research:remove-paper-from-project", projectId, paperId),
  addNoteToProject: (projectId: string, folder: string, fileName: string) =>
    safeInvoke("research:add-note-to-project", projectId, folder, fileName),
  removeNoteFromProject: (projectId: string, folder: string, fileName: string) =>
    safeInvoke("research:remove-note-from-project", projectId, folder, fileName),
  createProjectTask: (projectId: string, title: string, linkedPaperIds?: string[], dueAt?: string) =>
    safeInvoke("research:create-project-task", projectId, title, linkedPaperIds, dueAt),
  updateProjectTask: (projectId: string, taskId: string, patch: unknown) =>
    safeInvoke("research:update-project-task", projectId, taskId, patch),
  deleteProjectTask: (projectId: string, taskId: string) =>
    safeInvoke("research:delete-project-task", projectId, taskId),
  listSavedSearches: () => safeInvoke("research:list-saved-searches"),
  createSavedSearch: (name: string, query: string, mode: string) =>
    safeInvoke("research:create-saved-search", name, query, mode),
  refreshSavedSearch: (savedSearchId: string) =>
    safeInvoke("research:refresh-saved-search", savedSearchId),
  deleteSavedSearch: (savedSearchId: string) =>
    safeInvoke("research:delete-saved-search", savedSearchId),
  listWatchFolders: () => safeInvoke("research:list-watch-folders"),
  addWatchFolder: (folderPath: string) => safeInvoke("research:add-watch-folder", folderPath),
  removeWatchFolder: (watchFolderId: string) =>
    safeInvoke("research:remove-watch-folder", watchFolderId),
  pickFolder: () => safeInvoke("research:pick-folder"),
  importIdentifier: (input: string) => safeInvoke("research:import-identifier", input),
  batchImportIdentifiers: (inputs: string[]) => safeInvoke("research:batch-import-identifiers", inputs),
  exportCitations: (paperIds: string[], format: "bibtex" | "ris") =>
    safeInvoke("research:export-citations", paperIds, format),
  saveCitationsToFile: (paperIds: string[], format: "bibtex" | "ris") =>
    safeInvoke("research:save-citations-to-file", paperIds, format),
  copyText: (text: string) => safeInvoke("research:copy-text", text),
  createBackup: (passphrase?: string) => safeInvoke("research:create-backup", passphrase),
  restoreBackup: (passphrase?: string) => safeInvoke("research:restore-backup", passphrase),
  getCitationGraph: (paperId: string) => safeInvoke("research:get-citation-graph", paperId),
  discoverSearch: (request: unknown) => safeInvoke("research:discover-search", request),
  discoverLatest: (request: unknown) => safeInvoke("research:discover-latest", request),
  discoverWorks: (request: unknown) => safeInvoke("research:discover-works", request),
  checkOpenAlexKey: (key: string) => safeInvoke("research:check-openalex-key", key),
  getNoteLinkGraph: (folder: string, fileName: string) =>
    safeInvoke("research:get-note-link-graph", folder, fileName),
  listNoteFolders: () => safeInvoke("research:list-note-folders"),
  createNoteFolder: (name: string) => safeInvoke("research:create-note-folder", name),
  renameNoteFolder: (oldName: string, newName: string) =>
    safeInvoke("research:rename-note-folder", oldName, newName),
  deleteNoteFolder: (name: string) => safeInvoke("research:delete-note-folder", name),
  listNoteFiles: (folder: string) => safeInvoke("research:list-note-files", folder),
  createNoteFile: (folder: string, title: string) => safeInvoke("research:create-note-file", folder, title),
  renameNoteFile: (folder: string, oldName: string, newName: string) =>
    safeInvoke("research:rename-note-file", folder, oldName, newName),
  deleteNoteFile: (folder: string, fileName: string) =>
    safeInvoke("research:delete-note-file", folder, fileName),
  getNoteContent: (folder: string, fileName: string) =>
    safeInvoke("research:get-note-content", folder, fileName),
  saveNoteContent: (folder: string, fileName: string, content: string) =>
    safeInvoke("research:save-note-content", folder, fileName, content),
  getUpdateStatus: () => safeInvoke("research:get-update-status"),
  openExternal: (url: string) => safeInvoke("research:open-external", url),
  listCategories: () => safeInvoke("research:list-categories"),
  createCategory: (name: string, color: string) => safeInvoke("research:create-category", name, color),
  updateCategory: (categoryId: string, name: string, color: string) =>
    safeInvoke("research:update-category", categoryId, name, color),
  deleteCategory: (categoryId: string) => safeInvoke("research:delete-category", categoryId),
  movePaperToCategory: (paperId: string, categoryId: string) =>
    safeInvoke("research:move-paper-to-category", paperId, categoryId),
  updatePaperProgress: (paperId: string, progress: {
    views?: number;
    timeSpentSeconds?: number;
    readingProgress?: number;
    lastOpenedAt?: string;
  }) => safeInvoke("research:update-paper-progress", paperId, progress),
  onMenuEvent: (channel: string, callback: (...args: unknown[]) => void) =>
    safeSubscribe(channel, callback)
});

console.log("[Preload] ResearchHub IPC bridge initialized successfully");
