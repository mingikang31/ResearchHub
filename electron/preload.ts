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

contextBridge.exposeInMainWorld("researchAPI", {
  listPapers: () => ipcRenderer.invoke("research:list-papers"),
  getPaperPdfData: (paperId: string) => ipcRenderer.invoke("research:get-paper-pdf-data", paperId),
  importPdf: (sourcePath: string) => ipcRenderer.invoke("research:import-pdf", sourcePath),
  updatePaper: (paperId: string, patch: unknown) => ipcRenderer.invoke("research:update-paper", paperId, patch),
  deletePaper: (paperId: string) => ipcRenderer.invoke("research:delete-paper", paperId),
  pickPdfs: () => ipcRenderer.invoke("research:pick-pdfs"),
  listHighlights: (paperId: string) => ipcRenderer.invoke("research:list-highlights", paperId),
  addHighlight: (paperId: string, highlight: HighlightPayload) =>
    ipcRenderer.invoke("research:add-highlight", paperId, highlight),
  deleteHighlight: (paperId: string, highlightId: string) =>
    ipcRenderer.invoke("research:delete-highlight", paperId, highlightId),
  searchScholarly: (query: string) => ipcRenderer.invoke("research:search-scholarly", query),
  discoveryFeed: (topic: string) => ipcRenderer.invoke("research:discovery-feed", topic),
  askAI: (paperId: string, question: string, options?: { provider?: string; model?: string; apiKey?: string }) =>
    ipcRenderer.invoke("research:ask-ai", paperId, question, options),
  listNoteFolders: () => ipcRenderer.invoke("research:list-note-folders"),
  createNoteFolder: (name: string) => ipcRenderer.invoke("research:create-note-folder", name),
  renameNoteFolder: (oldName: string, newName: string) =>
    ipcRenderer.invoke("research:rename-note-folder", oldName, newName),
  deleteNoteFolder: (name: string) => ipcRenderer.invoke("research:delete-note-folder", name),
  listNoteFiles: (folder: string) => ipcRenderer.invoke("research:list-note-files", folder),
  createNoteFile: (folder: string, title: string) => ipcRenderer.invoke("research:create-note-file", folder, title),
  renameNoteFile: (folder: string, oldName: string, newName: string) =>
    ipcRenderer.invoke("research:rename-note-file", folder, oldName, newName),
  deleteNoteFile: (folder: string, fileName: string) =>
    ipcRenderer.invoke("research:delete-note-file", folder, fileName),
  getNoteContent: (folder: string, fileName: string) =>
    ipcRenderer.invoke("research:get-note-content", folder, fileName),
  saveNoteContent: (folder: string, fileName: string, content: string) =>
    ipcRenderer.invoke("research:save-note-content", folder, fileName, content),
  getUpdateStatus: () => ipcRenderer.invoke("research:get-update-status"),
  openExternal: (url: string) => ipcRenderer.invoke("research:open-external", url),
  listCategories: () => ipcRenderer.invoke("research:list-categories"),
  createCategory: (name: string, color: string) => ipcRenderer.invoke("research:create-category", name, color),
  updateCategory: (categoryId: string, name: string, color: string) =>
    ipcRenderer.invoke("research:update-category", categoryId, name, color),
  deleteCategory: (categoryId: string) => ipcRenderer.invoke("research:delete-category", categoryId),
  movePaperToCategory: (paperId: string, categoryId: string) =>
    ipcRenderer.invoke("research:move-paper-to-category", paperId, categoryId),
  updatePaperProgress: (paperId: string, progress: {
    views?: number;
    timeSpentSeconds?: number;
    readingProgress?: number;
    lastOpenedAt?: string;
  }) => ipcRenderer.invoke("research:update-paper-progress", paperId, progress),
  onMenuEvent: (channel: string, callback: (...args: unknown[]) => void) => {
    const listener = (_event: unknown, ...args: unknown[]) => callback(...args);
    ipcRenderer.on(channel, listener);
    return () => ipcRenderer.removeListener(channel, listener);
  }
});
