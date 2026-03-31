const { contextBridge, ipcRenderer } = require("electron");

contextBridge.exposeInMainWorld("researchAPI", {
  // Papers
  listPapers: () => ipcRenderer.invoke("research:list-papers"),
  getPaperPdfData: (paperId) => ipcRenderer.invoke("research:get-paper-pdf-data", paperId),
  importPdf: (sourcePath) => ipcRenderer.invoke("research:import-pdf", sourcePath),
  updatePaper: (paperId, patch) => ipcRenderer.invoke("research:update-paper", paperId, patch),
  deletePaper: (paperId) => ipcRenderer.invoke("research:delete-paper", paperId),
  pickPdfs: () => ipcRenderer.invoke("research:pick-pdfs"),

  // Highlights
  listHighlights: (paperId) => ipcRenderer.invoke("research:list-highlights", paperId),
  addHighlight: (paperId, highlight) => ipcRenderer.invoke("research:add-highlight", paperId, highlight),
  deleteHighlight: (paperId, highlightId) => ipcRenderer.invoke("research:delete-highlight", paperId, highlightId),

  // Search & Discovery & AI
  searchScholarly: (query) => ipcRenderer.invoke("research:search-scholarly", query),
  discoveryFeed: (topic) => ipcRenderer.invoke("research:discovery-feed", topic),
  askAI: (paperId, question, apiKey) => ipcRenderer.invoke("research:ask-ai", paperId, question, apiKey),

  // Notes
  listNoteFolders: () => ipcRenderer.invoke("research:list-note-folders"),
  createNoteFolder: (name) => ipcRenderer.invoke("research:create-note-folder", name),
  renameNoteFolder: (oldName, newName) => ipcRenderer.invoke("research:rename-note-folder", oldName, newName),
  deleteNoteFolder: (name) => ipcRenderer.invoke("research:delete-note-folder", name),
  listNoteFiles: (folder) => ipcRenderer.invoke("research:list-note-files", folder),
  createNoteFile: (folder, title) => ipcRenderer.invoke("research:create-note-file", folder, title),
  renameNoteFile: (folder, oldName, newName) => ipcRenderer.invoke("research:rename-note-file", folder, oldName, newName),
  deleteNoteFile: (folder, fileName) => ipcRenderer.invoke("research:delete-note-file", folder, fileName),
  getNoteContent: (folder, fileName) => ipcRenderer.invoke("research:get-note-content", folder, fileName),
  saveNoteContent: (folder, fileName, content) => ipcRenderer.invoke("research:save-note-content", folder, fileName, content),

  // Categories
  listCategories: () => ipcRenderer.invoke("research:list-categories"),
  createCategory: (name, color) => ipcRenderer.invoke("research:create-category", name, color),
  updateCategory: (categoryId, name, color) => ipcRenderer.invoke("research:update-category", categoryId, name, color),
  deleteCategory: (categoryId) => ipcRenderer.invoke("research:delete-category", categoryId),
  movePaperToCategory: (paperId, categoryId) => ipcRenderer.invoke("research:move-paper-to-category", paperId, categoryId),
  updatePaperProgress: (paperId, progress) => ipcRenderer.invoke("research:update-paper-progress", paperId, progress),

  // Misc
  getUpdateStatus: () => ipcRenderer.invoke("research:get-update-status"),
  openExternal: (url) => ipcRenderer.invoke("research:open-external", url),

  // Menu events from main process
  onMenuEvent: (channel, callback) => {
    ipcRenderer.on(channel, (_event, ...args) => callback(...args));
    return () => ipcRenderer.removeAllListeners(channel);
  },
});
