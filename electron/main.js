const { app, BrowserWindow, dialog, ipcMain, shell, Menu, net } = require("electron");
const path = require("node:path");
const fs = require("node:fs/promises");
const { randomUUID } = require("node:crypto");
const { pathToFileURL } = require("node:url");

const UNCATEGORIZED_ID = "uncategorized";
let mainWindow = null;
let isDev = false;

// ── Storage paths ──────────────────────────────────────────────────────────

function getProjectRoot() {
  return isDev ? path.join(__dirname, "..") : path.join(app.getAppPath(), "..");
}

function getStorePath() {
  return path.join(getProjectRoot(), "data", "researchhub-data.json");
}

function getPapersDir() {
  return path.join(getProjectRoot(), "data", "papers");
}

function getNotesRoot() {
  return path.join(getProjectRoot(), "data", "notebooks");
}

// ── JSON store ─────────────────────────────────────────────────────────────

async function readStore() {
  try {
    const content = await fs.readFile(getStorePath(), "utf-8");
    const parsed = JSON.parse(content);

    const categories = Array.isArray(parsed.categories) ? parsed.categories : [];
    if (!categories.find((c) => c.id === UNCATEGORIZED_ID)) {
      categories.unshift({
        id: UNCATEGORIZED_ID,
        name: "Uncategorized",
        color: "#94a3b8",
        createdAt: new Date().toISOString(),
      });
    }

    const papers = Array.isArray(parsed.papers)
      ? parsed.papers.map((p) => ({
          ...p,
          categoryId: p.categoryId || UNCATEGORIZED_ID,
          views: p.views || 0,
          timeSpentSeconds: p.timeSpentSeconds || 0,
          readingProgress: p.readingProgress || 0,
        }))
      : [];

    return { papers, categories, highlights: parsed.highlights || {} };
  } catch {
    return {
      papers: [],
      categories: [
        {
          id: UNCATEGORIZED_ID,
          name: "Uncategorized",
          color: "#94a3b8",
          createdAt: new Date().toISOString(),
        },
      ],
      highlights: {},
    };
  }
}

async function writeStore(payload) {
  const storePath = getStorePath();
  await fs.mkdir(path.dirname(storePath), { recursive: true });
  await fs.writeFile(storePath, JSON.stringify(payload, null, 2), "utf-8");
}

// ── HTTP helper (uses Electron's net for proxy/cert support) ───────────────

function httpGet(url) {
  return new Promise((resolve, reject) => {
    const request = net.request(url);
    let body = "";
    request.on("response", (response) => {
      response.on("data", (chunk) => { body += chunk.toString(); });
      response.on("end", () => {
        if (response.statusCode >= 200 && response.statusCode < 300) {
          try { resolve(JSON.parse(body)); }
          catch { resolve(body); }
        } else {
          reject(new Error(`HTTP ${response.statusCode}: ${body.slice(0, 200)}`));
        }
      });
    });
    request.on("error", reject);
    request.end();
  });
}

function httpPost(url, jsonBody, headers = {}) {
  return new Promise((resolve, reject) => {
    const request = net.request({ method: "POST", url });
    request.setHeader("Content-Type", "application/json");
    for (const [k, v] of Object.entries(headers)) {
      request.setHeader(k, v);
    }
    let body = "";
    request.on("response", (response) => {
      response.on("data", (chunk) => { body += chunk.toString(); });
      response.on("end", () => {
        if (response.statusCode >= 200 && response.statusCode < 300) {
          try { resolve(JSON.parse(body)); }
          catch { resolve(body); }
        } else {
          reject(new Error(`HTTP ${response.statusCode}: ${body.slice(0, 300)}`));
        }
      });
    });
    request.on("error", reject);
    request.write(JSON.stringify(jsonBody));
    request.end();
  });
}

// ── Papers ─────────────────────────────────────────────────────────────────

async function listPapers() {
  const state = await readStore();
  return state.papers.map((p) => ({
    ...p,
    pdfUrl: pathToFileURL(p.localPath).toString(),
  }));
}

async function pickPdfs() {
  const result = await dialog.showOpenDialog({
    properties: ["openFile", "multiSelections"],
    filters: [{ name: "PDF", extensions: ["pdf"] }],
  });
  return result.canceled ? [] : result.filePaths;
}

async function importPdf(sourcePath) {
  const state = await readStore();
  const normalizedSource = path.resolve(sourcePath);

  const existing = state.papers.find((p) => p.sourcePath === normalizedSource);
  if (existing) {
    return { ...existing, pdfUrl: pathToFileURL(existing.localPath).toString() };
  }

  const id = randomUUID();
  const paperDir = getPapersDir();
  await fs.mkdir(paperDir, { recursive: true });

  const destinationPath = path.join(paperDir, `${id}.pdf`);
  await fs.copyFile(normalizedSource, destinationPath);

  const paper = {
    id,
    sourcePath: normalizedSource,
    localPath: destinationPath,
    title: path.basename(sourcePath, ".pdf"),
    authors: [],
    referenceEstimate: 0,
    importedAt: new Date().toISOString(),
    categoryId: UNCATEGORIZED_ID,
    views: 0,
    timeSpentSeconds: 0,
    readingProgress: 0,
  };

  state.papers = [paper, ...state.papers];
  await writeStore(state);
  return { ...paper, pdfUrl: pathToFileURL(paper.localPath).toString() };
}

async function getPaperPdfData(paperId) {
  const state = await readStore();
  const paper = state.papers.find((p) => p.id === paperId);
  if (!paper) throw new Error("Paper not found");
  const pdf = await fs.readFile(paper.localPath);
  return pdf.toString("base64");
}

async function updatePaper(paperId, patch) {
  const state = await readStore();
  const index = state.papers.findIndex((p) => p.id === paperId);
  if (index === -1) throw new Error("Paper not found");

  state.papers[index] = { ...state.papers[index], ...patch };
  await writeStore(state);
  return { ...state.papers[index], pdfUrl: pathToFileURL(state.papers[index].localPath).toString() };
}

async function deletePaper(paperId) {
  const state = await readStore();
  const index = state.papers.findIndex((p) => p.id === paperId);
  if (index === -1) throw new Error("Paper not found");

  const paper = state.papers[index];

  // Remove PDF file
  try { await fs.unlink(paper.localPath); } catch { /* may already be gone */ }

  // Remove highlights
  delete state.highlights[paperId];

  // Remove paper
  state.papers.splice(index, 1);
  await writeStore(state);
}

// ── Categories ─────────────────────────────────────────────────────────────

async function listCategories() {
  const state = await readStore();
  return state.categories;
}

async function createCategory(name, color) {
  const state = await readStore();
  state.categories.push({
    id: randomUUID(),
    name: name.trim(),
    color: color || "#3b82f6",
    createdAt: new Date().toISOString(),
  });
  await writeStore(state);
  return state.categories;
}

async function updateCategory(categoryId, name, color) {
  const state = await readStore();
  const index = state.categories.findIndex((c) => c.id === categoryId);
  if (index === -1) throw new Error("Category not found");

  state.categories[index] = { ...state.categories[index], name: name.trim(), color };
  await writeStore(state);
  return state.categories;
}

async function deleteCategory(categoryId) {
  const state = await readStore();
  state.papers = state.papers.map((p) =>
    p.categoryId === categoryId ? { ...p, categoryId: UNCATEGORIZED_ID } : p
  );
  state.categories = state.categories.filter((c) => c.id !== categoryId);
  await writeStore(state);
  return state.categories;
}

async function movePaperToCategory(paperId, categoryId) {
  const state = await readStore();
  const index = state.papers.findIndex((p) => p.id === paperId);
  if (index === -1) throw new Error("Paper not found");

  state.papers[index].categoryId = categoryId;
  await writeStore(state);
  return { ...state.papers[index], pdfUrl: pathToFileURL(state.papers[index].localPath).toString() };
}

async function updatePaperProgress(paperId, progress) {
  const state = await readStore();
  const index = state.papers.findIndex((p) => p.id === paperId);
  if (index === -1) throw new Error("Paper not found");

  const cur = state.papers[index];
  state.papers[index] = {
    ...cur,
    views: progress.views !== undefined ? progress.views : cur.views,
    timeSpentSeconds: progress.timeSpentSeconds !== undefined ? progress.timeSpentSeconds : cur.timeSpentSeconds,
    readingProgress: progress.readingProgress !== undefined ? progress.readingProgress : cur.readingProgress,
    lastOpenedAt: progress.lastOpenedAt || cur.lastOpenedAt,
  };
  await writeStore(state);
  return { ...state.papers[index], pdfUrl: pathToFileURL(state.papers[index].localPath).toString() };
}

// ── Highlights ─────────────────────────────────────────────────────────────

async function listHighlights(paperId) {
  const state = await readStore();
  return state.highlights[paperId] || [];
}

async function addHighlight(paperId, highlight) {
  const state = await readStore();
  const current = state.highlights[paperId] || [];
  state.highlights[paperId] = [highlight, ...current];
  await writeStore(state);
  return state.highlights[paperId];
}

async function deleteHighlight(paperId, highlightId) {
  const state = await readStore();
  const current = state.highlights[paperId] || [];
  state.highlights[paperId] = current.filter((h) => h.id !== highlightId);
  await writeStore(state);
  return state.highlights[paperId];
}

// ── Scholarly Search (OpenAlex + Crossref) ─────────────────────────────────

async function searchScholarly(query) {
  if (!query || !query.trim()) return [];

  const encoded = encodeURIComponent(query.trim());
  const results = [];

  // OpenAlex search
  try {
    const data = await httpGet(
      `https://api.openalex.org/works?search=${encoded}&per_page=10&mailto=researchhub@localhost`
    );
    if (data && Array.isArray(data.results)) {
      for (const work of data.results) {
        results.push({
          id: work.id || randomUUID(),
          title: work.title || "Untitled",
          authors: (work.authorships || [])
            .slice(0, 5)
            .map((a) => a.author?.display_name || "Unknown"),
          year: work.publication_year || null,
          source: "OpenAlex",
          url: work.doi ? `https://doi.org/${work.doi.replace("https://doi.org/", "")}` : work.id,
          abstract: work.abstract_inverted_index
            ? reconstructAbstract(work.abstract_inverted_index)
            : null,
          citationCount: work.cited_by_count || 0,
        });
      }
    }
  } catch (err) {
    console.error("OpenAlex search failed:", err.message);
  }

  // Crossref search (supplement if OpenAlex returned few results)
  if (results.length < 5) {
    try {
      const data = await httpGet(
        `https://api.crossref.org/works?query=${encoded}&rows=10&select=DOI,title,author,published-print,abstract`
      );
      if (data && data.message && Array.isArray(data.message.items)) {
        for (const item of data.message.items) {
          const doi = item.DOI;
          // Skip if we already have this DOI from OpenAlex
          if (doi && results.some((r) => r.url && r.url.includes(doi))) continue;

          results.push({
            id: doi || randomUUID(),
            title: Array.isArray(item.title) ? item.title[0] : item.title || "Untitled",
            authors: (item.author || []).slice(0, 5).map((a) => `${a.given || ""} ${a.family || ""}`.trim()),
            year: item["published-print"]?.["date-parts"]?.[0]?.[0] || null,
            source: "Crossref",
            url: doi ? `https://doi.org/${doi}` : null,
            abstract: item.abstract ? item.abstract.replace(/<[^>]+>/g, "").slice(0, 500) : null,
            citationCount: 0,
          });
        }
      }
    } catch (err) {
      console.error("Crossref search failed:", err.message);
    }
  }

  return results;
}

function reconstructAbstract(invertedIndex) {
  if (!invertedIndex || typeof invertedIndex !== "object") return null;
  const words = [];
  for (const [word, positions] of Object.entries(invertedIndex)) {
    for (const pos of positions) {
      words[pos] = word;
    }
  }
  return words.join(" ").slice(0, 500);
}

// ── Discovery Feed (OpenAlex) ──────────────────────────────────────────────

async function discoveryFeed(topic) {
  if (!topic || !topic.trim()) return [];

  const encoded = encodeURIComponent(topic.trim());
  const results = [];

  try {
    // Get recent high-impact works on the topic
    const data = await httpGet(
      `https://api.openalex.org/works?search=${encoded}&per_page=15&sort=cited_by_count:desc&filter=from_publication_date:2023-01-01&mailto=researchhub@localhost`
    );
    if (data && Array.isArray(data.results)) {
      for (const work of data.results) {
        results.push({
          id: work.id || randomUUID(),
          title: work.title || "Untitled",
          authors: (work.authorships || [])
            .slice(0, 5)
            .map((a) => a.author?.display_name || "Unknown"),
          year: work.publication_year || null,
          topic,
          source: "OpenAlex",
          url: work.doi ? `https://doi.org/${work.doi.replace("https://doi.org/", "")}` : work.id,
          abstract: work.abstract_inverted_index
            ? reconstructAbstract(work.abstract_inverted_index)
            : null,
          citationCount: work.cited_by_count || 0,
        });
      }
    }
  } catch (err) {
    console.error("Discovery feed failed:", err.message);
  }

  return results;
}

// ── AI Assistant (OpenAI-compatible) ───────────────────────────────────────

async function askAI(paperId, question, apiKey) {
  // Read paper text for context
  let paperText = "";
  let paperTitle = "";
  try {
    const state = await readStore();
    const paper = state.papers.find((p) => p.id === paperId);
    if (paper) {
      paperTitle = paper.title;
      // Try to read PDF text using basic extraction
      try {
        const pdfBuffer = await fs.readFile(paper.localPath);
        // Extract raw text from PDF (basic approach — scan for text streams)
        const raw = pdfBuffer.toString("utf-8", 0, Math.min(pdfBuffer.length, 200000));
        // Pull readable ASCII text chunks
        const textChunks = raw.match(/[\x20-\x7E]{20,}/g);
        if (textChunks) {
          paperText = textChunks.join(" ").slice(0, 8000);
        }
      } catch { /* extraction failed, proceed without context */ }
    }
  } catch { /* store read failed */ }

  if (!apiKey) {
    return {
      usedModel: "none",
      answer: "Please enter an OpenAI API key to use AI features. Your key is sent directly to OpenAI and never stored.",
      contextSnippet: "",
    };
  }

  const systemPrompt = `You are a helpful research assistant analyzing academic papers. Be concise, accurate, and cite specific findings from the paper when possible. If you don't have enough context to answer, say so clearly.`;

  const userPrompt = paperText
    ? `Paper title: "${paperTitle}"\n\nPaper excerpt:\n${paperText.slice(0, 6000)}\n\nQuestion: ${question}`
    : `Paper title: "${paperTitle}"\n\nQuestion: ${question}\n\n(Note: Could not extract text from this PDF. Answer based on the title and your knowledge, but note any limitations.)`;

  try {
    const response = await httpPost(
      "https://api.openai.com/v1/chat/completions",
      {
        model: "gpt-4o-mini",
        messages: [
          { role: "system", content: systemPrompt },
          { role: "user", content: userPrompt },
        ],
        max_tokens: 1000,
        temperature: 0.3,
      },
      { Authorization: `Bearer ${apiKey}` }
    );

    return {
      usedModel: response.model || "gpt-4o-mini",
      answer: response.choices?.[0]?.message?.content || "No response received.",
      contextSnippet: paperText.slice(0, 200),
    };
  } catch (err) {
    return {
      usedModel: "error",
      answer: `AI request failed: ${err.message}. Check your API key and try again.`,
      contextSnippet: "",
    };
  }
}

// ── Notes management ───────────────────────────────────────────────────────

async function ensureNotesRoot() {
  await fs.mkdir(getNotesRoot(), { recursive: true });
}

async function listNoteFolders() {
  await ensureNotesRoot();
  const entries = await fs.readdir(getNotesRoot(), { withFileTypes: true });
  return entries.filter((e) => e.isDirectory()).map((e) => e.name).sort();
}

async function createNoteFolder(name) {
  await ensureNotesRoot();
  await fs.mkdir(path.join(getNotesRoot(), name), { recursive: true });
  return listNoteFolders();
}

async function renameNoteFolder(oldName, newName) {
  const oldPath = path.join(getNotesRoot(), oldName);
  const newPath = path.join(getNotesRoot(), newName.trim());
  await fs.rename(oldPath, newPath);
  return listNoteFolders();
}

async function deleteNoteFolder(name) {
  const folderPath = path.join(getNotesRoot(), name);
  await fs.rm(folderPath, { recursive: true, force: true });
  return listNoteFolders();
}

async function listNoteFiles(folder) {
  const folderPath = path.join(getNotesRoot(), folder);
  await fs.mkdir(folderPath, { recursive: true });
  const entries = await fs.readdir(folderPath, { withFileTypes: true });
  return entries
    .filter((e) => e.isFile() && e.name.endsWith(".md"))
    .map((e) => e.name)
    .sort();
}

async function createNoteFile(folder, title) {
  const fileName = `${title.replace(/\.md$/i, "")}.md`;
  const filePath = path.join(getNotesRoot(), folder, fileName);
  await fs.writeFile(filePath, `# ${title}\n\n`, "utf-8");
  return listNoteFiles(folder);
}

async function renameNoteFile(folder, oldName, newName) {
  const newFileName = newName.endsWith(".md") ? newName : `${newName}.md`;
  const oldPath = path.join(getNotesRoot(), folder, oldName);
  const newPath = path.join(getNotesRoot(), folder, newFileName);
  await fs.rename(oldPath, newPath);
  return listNoteFiles(folder);
}

async function deleteNoteFile(folder, fileName) {
  const filePath = path.join(getNotesRoot(), folder, fileName);
  await fs.unlink(filePath);
  return listNoteFiles(folder);
}

async function getNoteContent(folder, fileName) {
  const filePath = path.join(getNotesRoot(), folder, fileName);
  try {
    return await fs.readFile(filePath, "utf-8");
  } catch {
    return "# New Note\n";
  }
}

async function saveNoteContent(folder, fileName, content) {
  const filePath = path.join(getNotesRoot(), folder, fileName);
  await fs.writeFile(filePath, content, "utf-8");
}

// ── Window management ──────────────────────────────────────────────────────

function createMainWindow() {
  mainWindow = new BrowserWindow({
    width: 1520,
    height: 920,
    minWidth: 1200,
    minHeight: 700,
    title: "ResearchHub",
    titleBarStyle: "hiddenInset",
    trafficLightPosition: { x: 16, y: 16 },
    vibrancy: "sidebar",
    webPreferences: {
      preload: path.join(__dirname, "preload.js"),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: false,
    },
  });

  if (isDev) {
    mainWindow.loadURL("http://localhost:5173");
  } else {
    mainWindow.loadFile(path.join(__dirname, "../dist/index.html"));
  }

  mainWindow.on("closed", () => {
    mainWindow = null;
  });
}

function buildMenu() {
  const template = [
    {
      label: app.name,
      submenu: [
        { role: "about" },
        { type: "separator" },
        { role: "services" },
        { type: "separator" },
        { role: "hide" },
        { role: "hideOthers" },
        { role: "unhide" },
        { type: "separator" },
        { role: "quit" },
      ],
    },
    {
      label: "File",
      submenu: [
        {
          label: "Import PDF...",
          accelerator: "CmdOrCtrl+O",
          click: () => mainWindow?.webContents.send("menu:import-pdf"),
        },
        { type: "separator" },
        { role: "close" },
      ],
    },
    {
      label: "Edit",
      submenu: [
        { role: "undo" },
        { role: "redo" },
        { type: "separator" },
        { role: "cut" },
        { role: "copy" },
        { role: "paste" },
        { role: "selectAll" },
      ],
    },
    {
      label: "View",
      submenu: [
        {
          label: "Library",
          accelerator: "CmdOrCtrl+1",
          click: () => mainWindow?.webContents.send("menu:navigate", "library"),
        },
        {
          label: "Notebooks",
          accelerator: "CmdOrCtrl+2",
          click: () => mainWindow?.webContents.send("menu:navigate", "notebooks"),
        },
        {
          label: "Search",
          accelerator: "CmdOrCtrl+3",
          click: () => mainWindow?.webContents.send("menu:navigate", "search"),
        },
        {
          label: "Discovery",
          accelerator: "CmdOrCtrl+4",
          click: () => mainWindow?.webContents.send("menu:navigate", "discovery"),
        },
        {
          label: "AI Assistant",
          accelerator: "CmdOrCtrl+5",
          click: () => mainWindow?.webContents.send("menu:navigate", "ai"),
        },
        { type: "separator" },
        { role: "reload" },
        { role: "forceReload" },
        { role: "toggleDevTools" },
        { type: "separator" },
        { role: "togglefullscreen" },
      ],
    },
    {
      label: "Window",
      submenu: [{ role: "minimize" }, { role: "zoom" }, { type: "separator" }, { role: "front" }],
    },
  ];

  Menu.setApplicationMenu(Menu.buildFromTemplate(template));
}

// ── App lifecycle ──────────────────────────────────────────────────────────

app.whenReady().then(() => {
  isDev = !app.isPackaged;
  console.log("ResearchHub starting...", { isDev });

  buildMenu();

  // Papers
  ipcMain.handle("research:list-papers", listPapers);
  ipcMain.handle("research:get-paper-pdf-data", (_, paperId) => getPaperPdfData(paperId));
  ipcMain.handle("research:import-pdf", (_, sourcePath) => importPdf(sourcePath));
  ipcMain.handle("research:update-paper", (_, paperId, patch) => updatePaper(paperId, patch));
  ipcMain.handle("research:delete-paper", (_, paperId) => deletePaper(paperId));
  ipcMain.handle("research:pick-pdfs", pickPdfs);

  // Highlights
  ipcMain.handle("research:list-highlights", (_, paperId) => listHighlights(paperId));
  ipcMain.handle("research:add-highlight", (_, paperId, highlight) => addHighlight(paperId, highlight));
  ipcMain.handle("research:delete-highlight", (_, paperId, highlightId) => deleteHighlight(paperId, highlightId));

  // Search & Discovery & AI
  ipcMain.handle("research:search-scholarly", (_, query) => searchScholarly(query));
  ipcMain.handle("research:discovery-feed", (_, topic) => discoveryFeed(topic));
  ipcMain.handle("research:ask-ai", (_, paperId, question, apiKey) => askAI(paperId, question, apiKey));

  // Notes
  ipcMain.handle("research:list-note-folders", listNoteFolders);
  ipcMain.handle("research:create-note-folder", (_, name) => createNoteFolder(name));
  ipcMain.handle("research:rename-note-folder", (_, oldName, newName) => renameNoteFolder(oldName, newName));
  ipcMain.handle("research:delete-note-folder", (_, name) => deleteNoteFolder(name));
  ipcMain.handle("research:list-note-files", (_, folder) => listNoteFiles(folder));
  ipcMain.handle("research:create-note-file", (_, folder, title) => createNoteFile(folder, title));
  ipcMain.handle("research:rename-note-file", (_, folder, oldName, newName) => renameNoteFile(folder, oldName, newName));
  ipcMain.handle("research:delete-note-file", (_, folder, fileName) => deleteNoteFile(folder, fileName));
  ipcMain.handle("research:get-note-content", (_, folder, fileName) => getNoteContent(folder, fileName));
  ipcMain.handle("research:save-note-content", (_, folder, fileName, content) => saveNoteContent(folder, fileName, content));

  // Categories
  ipcMain.handle("research:list-categories", listCategories);
  ipcMain.handle("research:create-category", (_, name, color) => createCategory(name, color));
  ipcMain.handle("research:update-category", (_, categoryId, name, color) => updateCategory(categoryId, name, color));
  ipcMain.handle("research:delete-category", (_, categoryId) => deleteCategory(categoryId));
  ipcMain.handle("research:move-paper-to-category", (_, paperId, categoryId) => movePaperToCategory(paperId, categoryId));
  ipcMain.handle("research:update-paper-progress", (_, paperId, progress) => updatePaperProgress(paperId, progress));

  // Misc
  ipcMain.handle("research:get-update-status", () => "Up to date");
  ipcMain.handle("research:open-external", (_, url) => shell.openExternal(url));

  console.log("Creating main window...");
  createMainWindow();

  app.on("activate", () => {
    if (BrowserWindow.getAllWindows().length === 0) createMainWindow();
  });
});

app.on("window-all-closed", () => {
  if (process.platform !== "darwin") app.quit();
});
