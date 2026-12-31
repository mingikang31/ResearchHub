import { app, BrowserWindow, dialog, ipcMain, shell, Menu, clipboard, nativeTheme } from "electron";
import path from "node:path";
import fs from "node:fs/promises";
import { readFileSync, watch as watchFs, type FSWatcher } from "node:fs";
import { createHash, createCipheriv, createDecipheriv, randomBytes, randomUUID, scryptSync } from "node:crypto";
import { gzipSync, gunzipSync } from "node:zlib";
import { pathToFileURL } from "node:url";
import pdfParse from "pdf-parse";
import { autoUpdater } from "electron-updater";
import {
  checkOpenAlexKey,
  discoverLatest,
  discoverSearch,
  discoverWorks,
  type DiscoverLatestRequest,
  type DiscoverSearchRequest,
  type DiscoverWorksRequest
} from "./discover";
import { askProvider, DEFAULT_AI_MODELS, isAIProvider, listProviderModels, type AIProvider } from "./ai";
import { cleanMarkup, hasMarkup } from "./text";
import {
  buildCitationGraph,
  buildDuplicateGroups,
  buildLibrarySearchResults,
  buildNoteLinkGraph,
  buildRisCitation,
  type CitationGraph,
  type DuplicateGroup,
  type LibrarySearchMode,
  type LibrarySearchResult,
  type NoteLinkGraph
} from "./knowledge";
// Database temporarily disabled due to better-sqlite3 module loading issues
// Will use JSON storage (works perfectly fine for now)
// import {
//   initializeDatabase,
//   migrateFromJson,
//   getDatabasePath,
//   getDatabase,
//   closeDatabase,
//   searchPapers as dbSearchPapers,
//   type DbPaper,
//   type DbCategory,
//   type DbHighlight,
//   type DbProject,
//   type DbSavedSearch,
//   type DbWatchFolder
// } from "./database";

type Category = {
  id: string;
  name: string;
  color: string;
  createdAt: string;
};

type PaperRecord = {
  id: string;
  sourcePath: string;
  localPath: string;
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
  rawText?: string;
  referenceEstimate: number;
  importedAt: string;
  categoryId: string;
  views: number;
  timeSpentSeconds: number;
  lastOpenedAt?: string;
  readingProgress: number;
  readingList?: boolean;
};

type SavedHighlight = {
  id: string;
  content: unknown;
  position: unknown;
  comment?: {
    text?: string;
    emoji?: string;
  };
  createdAt: string;
};

type ProjectTask = {
  id: string;
  title: string;
  completed: boolean;
  note?: string;
  dueAt?: string;
  linkedPaperIds: string[];
  createdAt: string;
};

type ProjectRecord = {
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

type SavedSearch = {
  id: string;
  name: string;
  query: string;
  mode: "library" | "semantic" | "scholarly" | "discovery";
  alertCount: number;
  lastRunAt?: string;
  lastResultIds: string[];
  createdAt: string;
};

type WatchFolderRecord = {
  id: string;
  folderPath: string;
  active: boolean;
  importedCount: number;
  lastImportedAt?: string;
  createdAt: string;
};

type StoreShape = {
  papers: PaperRecord[];
  categories: Category[];
  highlights: Record<string, SavedHighlight[]>;
  projects: ProjectRecord[];
  savedSearches: SavedSearch[];
  watchFolders: WatchFolderRecord[];
};

const isDev = !app.isPackaged;
// Load the Vite dev server only for `npm run dev`; `npm start` sets RH_RENDERER=dist to use the built files.
const useDevServer = isDev && process.env.RH_RENDERER !== "dist";
const DEV_SERVER_URL = "http://localhost:5173";
let updateStatus = "Update check pending";
const PROJECT_COLOR_PALETTE = [
  "#0f766e",
  "#2563eb",
  "#dc2626",
  "#7c3aed",
  "#ca8a04",
  "#059669"
] as const;
const watchFolderWatchers = new Map<string, FSWatcher>();

type ScholarlyResult = {
  id: string;
  title: string;
  authors: string[];
  year?: number;
  source: "OpenAlex" | "Crossref";
  url?: string;
  abstract?: string;
};

type DiscoveryItem = {
  id: string;
  title: string;
  authors: string[];
  year?: number;
  topic: string;
  source: "OpenAlex";
  url?: string;
};

type PaperPatch = {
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

function sanitizeSegment(value: string, fallback: string): string {
  const cleaned = value.trim().replace(/[\\/:*?"<>|]/g, "-").replace(/\s+/g, " ");
  return cleaned.length ? cleaned : fallback;
}

function getNotesRoot(): string {
  return path.join(app.getPath("userData"), "notebooks");
}

async function ensureNotesRoot(): Promise<void> {
  await fs.mkdir(getNotesRoot(), { recursive: true });
}

function resolveSafeNotePath(folder: string, fileName?: string): string {
  const folderName = sanitizeSegment(folder, "Notes");
  const root = getNotesRoot();
  const resolvedFolder = path.resolve(root, folderName);

  if (!resolvedFolder.startsWith(path.resolve(root))) {
    throw new Error("Invalid folder path.");
  }

  if (!fileName) {
    return resolvedFolder;
  }

  const noteName = sanitizeSegment(fileName, "Untitled")
    .replace(/\.md$/i, "")
    .concat(".md");
  const resolvedFile = path.resolve(resolvedFolder, noteName);

  if (!resolvedFile.startsWith(path.resolve(root))) {
    throw new Error("Invalid note path.");
  }

  return resolvedFile;
}

async function listNoteFolders(): Promise<string[]> {
  await ensureNotesRoot();
  const entries = await fs.readdir(getNotesRoot(), { withFileTypes: true });
  return entries
    .filter((entry) => entry.isDirectory())
    .map((entry) => entry.name)
    .sort((a, b) => a.localeCompare(b));
}

async function createNoteFolder(name: string): Promise<string[]> {
  await ensureNotesRoot();
  const folderPath = resolveSafeNotePath(name);
  await fs.mkdir(folderPath, { recursive: true });
  return listNoteFolders();
}

async function renameNoteFolder(oldName: string, newName: string): Promise<string[]> {
  await ensureNotesRoot();
  const oldPath = resolveSafeNotePath(oldName);
  const newPath = resolveSafeNotePath(newName);

  await fs.mkdir(path.dirname(newPath), { recursive: true });
  await fs.rename(oldPath, newPath);
  return listNoteFolders();
}

async function deleteNoteFolder(name: string): Promise<string[]> {
  await ensureNotesRoot();
  const folderPath = resolveSafeNotePath(name);
  await fs.rm(folderPath, { recursive: true, force: true });
  return listNoteFolders();
}

async function listNoteFiles(folder: string): Promise<string[]> {
  await ensureNotesRoot();
  const folderPath = resolveSafeNotePath(folder);
  await fs.mkdir(folderPath, { recursive: true });

  const entries = await fs.readdir(folderPath, { withFileTypes: true });
  return entries
    .filter((entry) => entry.isFile() && entry.name.toLowerCase().endsWith(".md"))
    .map((entry) => entry.name)
    .sort((a, b) => a.localeCompare(b));
}

async function createNoteFile(folder: string, title: string): Promise<string[]> {
  await ensureNotesRoot();
  const targetPath = resolveSafeNotePath(folder, title);

  try {
    await fs.access(targetPath);
  } catch {
    const displayTitle = path.basename(targetPath, ".md");
    const template = `# ${displayTitle}\n\nWrite your research notes here.\n`;
    await fs.mkdir(path.dirname(targetPath), { recursive: true });
    await fs.writeFile(targetPath, template, "utf-8");
  }

  return listNoteFiles(folder);
}

async function renameNoteFile(folder: string, oldName: string, newName: string): Promise<string[]> {
  await ensureNotesRoot();
  const oldPath = resolveSafeNotePath(folder, oldName);
  const newPath = resolveSafeNotePath(folder, newName);
  await fs.rename(oldPath, newPath);
  return listNoteFiles(folder);
}

async function deleteNoteFile(folder: string, fileName: string): Promise<string[]> {
  await ensureNotesRoot();
  const targetPath = resolveSafeNotePath(folder, fileName);
  await fs.rm(targetPath, { force: true });
  return listNoteFiles(folder);
}

async function getNoteContent(folder: string, fileName: string): Promise<string> {
  await ensureNotesRoot();
  const targetPath = resolveSafeNotePath(folder, fileName);

  try {
    return await fs.readFile(targetPath, "utf-8");
  } catch {
    await fs.mkdir(path.dirname(targetPath), { recursive: true });
    await fs.writeFile(targetPath, "# New Note\n", "utf-8");
    return "# New Note\n";
  }
}

async function saveNoteContent(folder: string, fileName: string, content: string): Promise<void> {
  await ensureNotesRoot();
  const targetPath = resolveSafeNotePath(folder, fileName);
  await fs.mkdir(path.dirname(targetPath), { recursive: true });
  await fs.writeFile(targetPath, content, "utf-8");
}

async function listAllNoteRecords(): Promise<Array<{
  id: string;
  folder: string;
  fileName: string;
  title: string;
  content: string;
}>> {
  await ensureNotesRoot();
  const folders = await listNoteFolders();
  const records: Array<{
    id: string;
    folder: string;
    fileName: string;
    title: string;
    content: string;
  }> = [];

  for (const folder of folders) {
    const files = await listNoteFiles(folder);
    for (const fileName of files) {
      const content = await getNoteContent(folder, fileName);
      records.push({
        id: `${folder}/${fileName}`,
        folder,
        fileName,
        title: fileName.replace(/\.md$/i, ""),
        content
      });
    }
  }

  return records;
}

function extractHighlightText(highlight: SavedHighlight): string {
  const content = highlight.content as
    | { text?: string; image?: string; __snapshot?: string }
    | undefined;
  const commentText = highlight.comment?.text ?? "";
  const bodyText = content?.text ?? content?.__snapshot ?? "";
  return [bodyText, commentText].filter(Boolean).join("\n");
}

function getStorePath(): string {
  return path.join(getDataRoot(), "researchhub-data.json");
}

function getPapersDir(): string {
  return path.join(getDataRoot(), "papers");
}

// All app data (store, PDFs, notes) lives in Electron's userData directory, which is
// writable in packaged builds. Earlier versions kept it in <project>/data; that folder is
// only read by importLegacyProjectData() below.
function getDataRoot(): string {
  return app.getPath("userData");
}

function getLegacyDataRoot(): string {
  const appPath = app.getAppPath();
  return path.join(isDev ? appPath : path.dirname(appPath), "data");
}

/**
 * Deletes a saved PDF, but only from this library's own papers folder. A record can point elsewhere
 * (for example in a copied library), and that file is not ours to delete.
 */
async function removeSavedPdf(localPath: string | undefined): Promise<void> {
  if (!localPath || path.dirname(path.resolve(localPath)) !== path.resolve(getPapersDir())) return;
  await fs.rm(localPath, { force: true });
}

async function pathExists(targetPath: string): Promise<boolean> {
  try {
    await fs.access(targetPath);
    return true;
  } catch {
    return false;
  }
}

async function repairMissingLocalPdfs(state: StoreShape): Promise<void> {
  const papersDir = getPapersDir();
  await fs.mkdir(papersDir, { recursive: true });

  let changed = false;
  for (const paper of state.papers) {
    if (!paper.localPath) {
      continue;
    }

    if (await pathExists(paper.localPath)) {
      continue;
    }

    if (!paper.sourcePath || !(await pathExists(paper.sourcePath))) {
      continue;
    }

    const repairedPath = path.join(papersDir, `${paper.id}.pdf`);
    await fs.copyFile(paper.sourcePath, repairedPath);
    paper.localPath = repairedPath;
    changed = true;
  }

  if (changed) {
    await writeStore(state);
  }
}

const UNCATEGORIZED_ID = "uncategorized";
let storeWriteQueue: Promise<void> = Promise.resolve();
let storeLock: Promise<unknown> = Promise.resolve();

/**
 * Serializes read-modify-write cycles so two quick updates (e.g. the reading timer and a
 * metadata edit) cannot both read the same snapshot and drop one another's change.
 * Only used by short, local mutations; network-bound imports are not wrapped.
 */
function withStoreLock<T>(fn: () => Promise<T>): Promise<T> {
  const run = storeLock.then(fn, fn);
  storeLock = run.catch(() => undefined);
  return run;
}

function extractTopLevelJsonObject(content: string): string | null {
  const start = content.indexOf("{");
  if (start === -1) {
    return null;
  }

  let depth = 0;
  let inString = false;
  let escaped = false;

  for (let i = start; i < content.length; i++) {
    const char = content[i];

    if (inString) {
      if (escaped) {
        escaped = false;
      } else if (char === "\\") {
        escaped = true;
      } else if (char === '"') {
        inString = false;
      }
      continue;
    }

    if (char === '"') {
      inString = true;
      continue;
    }

    if (char === "{") {
      depth++;
      continue;
    }

    if (char === "}") {
      depth--;
      if (depth === 0) {
        return content.slice(start, i + 1);
      }
    }
  }

  return null;
}

// Damaged store contents already backed up this session, so repeated reads don't pile up copies.
const backedUpDamagedStores = new Set<string>();

function timestampForFileName(): string {
  return new Date().toISOString().replace(/[:.]/g, "-");
}

/**
 * Parses store JSON. If the file is damaged (for example a shorter write landed on top of
 * a longer one and left trailing bytes), the original is backed up next to the store and
 * the first complete top-level object is recovered. Unrecoverable files throw instead of
 * yielding an empty store, because the next write would then wipe the user's library.
 */
async function parseStoreContent(
  content: string,
  storePath: string,
  options: { persistRecovery: boolean } = { persistRecovery: true }
): Promise<Partial<StoreShape>> {
  try {
    return JSON.parse(content) as Partial<StoreShape>;
  } catch (parseError) {
    const backupPath = storePath.replace(/\.json$/, `.corrupt-${timestampForFileName()}.json`);
    const recovered = extractTopLevelJsonObject(content);
    let parsed: Partial<StoreShape> | null = null;
    try {
      parsed = recovered ? (JSON.parse(recovered) as Partial<StoreShape>) : null;
    } catch {
      parsed = null;
    }

    const backupKey = `${storePath}:${createHash("sha1").update(content).digest("hex")}`;
    if (options.persistRecovery && !backedUpDamagedStores.has(backupKey)) {
      backedUpDamagedStores.add(backupKey);
      await fs.copyFile(storePath, backupPath).catch(() => undefined);
    }

    if (!recovered || !parsed) {
      const reason = parseError instanceof Error ? parseError.message : String(parseError);
      throw new Error(
        `Your library file is damaged and could not be recovered (${reason}). ` +
        `It was left untouched and a copy was saved next to it as researchhub-data.corrupt-*.json.`
      );
    }

    console.warn(`[Store] Recovered damaged store; original backed up to ${backupPath}`);
    if (options.persistRecovery) {
      await writeStoreFileAtomically(storePath, `${recovered}\n`);
    }
    return parsed;
  }
}

function emptyStore(): StoreShape {
  return {
    papers: [],
    categories: [],
    highlights: {},
    projects: [],
    savedSearches: [],
    watchFolders: []
  };
}

function normalizeStore(parsed: Partial<StoreShape>): StoreShape {
  const categories = Array.isArray(parsed.categories) ? parsed.categories : [];
  if (!categories.find((cat) => cat.id === UNCATEGORIZED_ID)) {
    categories.unshift({
      id: UNCATEGORIZED_ID,
      name: "Uncategorized",
      color: "#94a3b8",
      createdAt: new Date().toISOString()
    });
  }

  // Older records may predate some fields; fill defaults so the renderer can rely on them.
  const papers = Array.isArray(parsed.papers)
    ? parsed.papers.map((paper) => ({
        ...paper,
        // Earlier imports kept publisher markup such as "Diffusion <scp>MRI</scp>".
        title: hasMarkup(paper.title) ? cleanMarkup(paper.title) || paper.title : paper.title,
        authors: Array.isArray(paper.authors) ? paper.authors : [],
        categoryId: paper.categoryId ?? UNCATEGORIZED_ID,
        abstract: hasMarkup(paper.abstract ?? paper.summary)
          ? cleanMarkup(paper.abstract ?? paper.summary, { keepParagraphs: true })
          : paper.abstract ?? paper.summary,
        views: paper.views ?? 0,
        timeSpentSeconds: paper.timeSpentSeconds ?? 0,
        readingProgress: paper.readingProgress ?? 0,
        referenceEstimate: paper.referenceEstimate ?? 0
      }))
    : [];

  return {
    papers,
    categories,
    highlights: parsed.highlights ?? {},
    projects: Array.isArray(parsed.projects) ? parsed.projects : [],
    savedSearches: Array.isArray(parsed.savedSearches) ? parsed.savedSearches : [],
    watchFolders: Array.isArray(parsed.watchFolders) ? parsed.watchFolders : []
  };
}

async function readStore(): Promise<StoreShape> {
  const storePath = getStorePath();
  // Let any queued write finish its rename so a read never sees pre-write state.
  await storeWriteQueue;
  let content: string;
  try {
    content = await fs.readFile(storePath, "utf-8");
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code === "ENOENT") {
      return normalizeStore(emptyStore());
    }
    throw error;
  }

  return normalizeStore(await parseStoreContent(content, storePath));
}

async function writeStoreFileAtomically(storePath: string, json: string): Promise<void> {
  const writeOperation = storeWriteQueue.then(async () => {
    await fs.mkdir(path.dirname(storePath), { recursive: true });
    const tempPath = `${storePath}.${process.pid}.tmp`;
    await fs.writeFile(tempPath, json, "utf-8");
    await fs.rename(tempPath, storePath);
  });

  storeWriteQueue = writeOperation.catch(() => undefined);
  await writeOperation;
}

async function writeStore(payload: StoreShape): Promise<void> {
  await writeStoreFileAtomically(getStorePath(), JSON.stringify(payload, null, 2));
}

/**
 * One-time, additive import of the library that older builds kept in <project>/data.
 * Copies PDFs and notes into userData and merges records by id; nothing in the legacy
 * folder is modified or deleted, and the current store is backed up first.
 */
async function importLegacyProjectData(): Promise<void> {
  const legacyRoot = getLegacyDataRoot();
  const dataRoot = getDataRoot();
  const markerPath = path.join(dataRoot, ".legacy-data-imported");
  const legacyStorePath = path.join(legacyRoot, "researchhub-data.json");

  if (path.resolve(legacyRoot) === path.resolve(dataRoot)) return;
  if (await pathExists(markerPath)) return;
  if (!(await pathExists(legacyStorePath))) return;

  const legacy = normalizeStore(
    await parseStoreContent(await fs.readFile(legacyStorePath, "utf-8"), legacyStorePath, {
      persistRecovery: false
    })
  );
  const current = await readStore();

  if (await pathExists(getStorePath())) {
    await fs.copyFile(
      getStorePath(),
      getStorePath().replace(/\.json$/, `.pre-legacy-import-${timestampForFileName()}.json`)
    );
  }

  const papersDir = getPapersDir();
  await fs.mkdir(papersDir, { recursive: true });
  const knownPaperIds = new Set(current.papers.map((paper) => paper.id));
  let importedPapers = 0;

  for (const paper of legacy.papers) {
    if (knownPaperIds.has(paper.id)) continue;

    let localPath = "";
    const candidates = [paper.localPath, path.join(legacyRoot, "papers", `${paper.id}.pdf`)].filter(Boolean);
    for (const candidate of candidates) {
      if (await pathExists(candidate)) {
        localPath = path.join(papersDir, `${paper.id}.pdf`);
        if (!(await pathExists(localPath))) {
          await fs.copyFile(candidate, localPath);
        }
        break;
      }
    }

    current.papers.push({ ...paper, localPath });
    knownPaperIds.add(paper.id);
    importedPapers++;
  }

  const mergeById = <T extends { id: string }>(target: T[], source: T[]) => {
    const ids = new Set(target.map((item) => item.id));
    for (const item of source) {
      if (!ids.has(item.id)) target.push(item);
    }
  };
  mergeById(current.categories, legacy.categories);
  mergeById(current.projects, legacy.projects);
  mergeById(current.savedSearches, legacy.savedSearches);
  mergeById(current.watchFolders, legacy.watchFolders);
  for (const [paperId, highlights] of Object.entries(legacy.highlights)) {
    if (!current.highlights[paperId]) current.highlights[paperId] = highlights;
  }

  const legacyNotesRoot = path.join(legacyRoot, "notebooks");
  if (await pathExists(legacyNotesRoot)) {
    await ensureNotesRoot();
    for (const entry of await fs.readdir(legacyNotesRoot, { withFileTypes: true })) {
      const target = path.join(getNotesRoot(), entry.name);
      if (entry.isDirectory() && !(await pathExists(target))) {
        await fs.cp(path.join(legacyNotesRoot, entry.name), target, { recursive: true });
      }
    }
  }

  await writeStore(current);
  await fs.writeFile(
    markerPath,
    JSON.stringify({ importedFrom: legacyRoot, importedPapers, at: new Date().toISOString() }, null, 2),
    "utf-8"
  );
  console.log(`[Store] Imported ${importedPapers} papers from legacy data folder ${legacyRoot}`);
}

const AUTHOR_PARTICLES = new Set([
  "al",
  "bin",
  "da",
  "de",
  "del",
  "della",
  "der",
  "di",
  "dos",
  "du",
  "la",
  "le",
  "van",
  "von"
]);

const AFFILIATION_HINTS = [
  "academy",
  "center",
  "centre",
  "clinic",
  "college",
  "corporation",
  "department",
  "faculty",
  "hospital",
  "institute",
  "laboratory",
  "school",
  "university"
];

function collapseWhitespace(value: string): string {
  return value.replace(/\s+/g, " ").trim();
}

function dedupeValues(values: string[]): string[] {
  const seen = new Set<string>();
  const deduped: string[] = [];

  for (const value of values) {
    const cleaned = collapseWhitespace(value);
    const key = cleaned.toLowerCase();
    if (!cleaned || seen.has(key)) {
      continue;
    }
    seen.add(key);
    deduped.push(cleaned);
  }

  return deduped;
}

function getFrontMatterText(text: string): string {
  const pages = text
    .split(/\f+/)
    .map((page) => page.trim())
    .filter((page) => page.length > 0);

  if (pages.length > 0) {
    return pages.slice(0, 2).join("\n");
  }

  return text.slice(0, 12000);
}

function getFrontMatterLines(text: string): string[] {
  return getFrontMatterText(text)
    .split("\n")
    .map((line) => collapseWhitespace(line))
    .filter((line) => line.length > 0)
    .slice(0, 120);
}

function containsContactOrUrl(value: string): boolean {
  return /\b\S+@\S+\b/.test(value) || /https?:\/\/\S+/i.test(value) || /\bwww\.\S+/i.test(value);
}

function isLikelySectionHeading(line: string): boolean {
  const normalized = line.toLowerCase().replace(/^[\d.\s]+/, "");
  return /^(abstract|acknowledg(?:e)?ments?|bibliography|contents|index terms|introduction|keywords?|references)\b/.test(normalized);
}

function isLikelyMetadataNoise(line: string): boolean {
  const lowered = line.toLowerCase();
  return (
    /^\d+$/.test(line) ||
    /^[ivxlcdm]+$/i.test(line) ||
    lowered.includes("arxiv") ||
    lowered.includes("copyright") ||
    lowered.includes("doi:") ||
    lowered.includes("issn") ||
    lowered.includes("isbn") ||
    lowered.includes("preprint") ||
    lowered.includes("proceedings of") ||
    lowered.includes("received ") ||
    lowered.includes("accepted ") ||
    lowered.includes("published ")
  );
}

function isLikelyAffiliationLine(line: string): boolean {
  const lowered = line.toLowerCase();
  return containsContactOrUrl(line) || AFFILIATION_HINTS.some((token) => lowered.includes(token));
}

function isCapitalizedNameToken(token: string): boolean {
  return /^\p{Lu}[\p{L}'`.-]*$/u.test(token) || /^\p{Lu}\.$/u.test(token);
}

function looksLikePersonName(candidate: string): boolean {
  const cleaned = collapseWhitespace(candidate.replace(/(^|[\s,;])[*#\d\u2020\u2021\u00a7]+(?=$|[\s,;])/gu, "$1"));
  if (!cleaned || cleaned.length < 5 || cleaned.length > 80) {
    return false;
  }

  if (containsContactOrUrl(cleaned) || isLikelyAffiliationLine(cleaned)) {
    return false;
  }

  const tokens = cleaned.split(/\s+/).filter(Boolean);
  if (tokens.length < 2 || tokens.length > 6) {
    return false;
  }

  let capitalizedCount = 0;
  for (const rawToken of tokens) {
    const token = rawToken.replace(/^[([{]+|[)\]}.,:;]+$/g, "");
    if (!token) {
      continue;
    }

    const lowered = token.toLowerCase();
    if (AUTHOR_PARTICLES.has(lowered)) {
      continue;
    }

    if (!isCapitalizedNameToken(token)) {
      return false;
    }

    capitalizedCount += 1;
  }

  return capitalizedCount >= 2;
}

function normalizeAuthorToken(token: string): string | undefined {
  let cleaned = token
    .replace(/\b\S+@\S+\b/g, " ")
    .replace(/https?:\/\/\S+/gi, " ")
    .replace(/\bORCID\b[:\s0-9-]*/gi, " ")
    .replace(/\([^)]*(corresponding author|equal contribution|contributed equally)[^)]*\)/gi, " ")
    .replace(/(^|[\s,;])[*#\d\u2020\u2021\u00a7]+(?=$|[\s,;])/gu, "$1")
    .replace(/\s+/g, " ")
    .trim()
    .replace(/^[,;:.\- ]+|[,;:.\- ]+$/g, "");

  if (!cleaned) {
    return undefined;
  }

  const commaParts = cleaned.split(",").map((part) => collapseWhitespace(part));
  if (commaParts.length === 2 && commaParts.every((part) => part.length > 0)) {
    cleaned = `${commaParts[1]} ${commaParts[0]}`;
  }

  cleaned = collapseWhitespace(cleaned);
  return looksLikePersonName(cleaned) ? cleaned : undefined;
}

function extractPersonNamesFromText(text: string): string[] {
  const normalized = text
    .replace(/\r/g, "\n")
    .replace(/[|•·]/g, ";");

  const names: string[] = [];
  const directSegments = normalized
    .split(/;|\band\b|&|\n/gi)
    .map((segment) => collapseWhitespace(segment))
    .filter((segment) => segment.length > 0);

  for (const segment of directSegments) {
    const direct = normalizeAuthorToken(segment);
    if (direct) {
      names.push(direct);
      continue;
    }

    const regexMatches = segment.match(/\b(?:\p{Lu}[\p{L}'`.-]*|\p{Lu}\.)(?:\s+(?:\p{Lu}[\p{L}'`.-]*|\p{Lu}\.|al|bin|da|de|del|della|der|di|dos|du|la|le|van|von)){1,5}\b/gu) ?? [];
    for (const match of regexMatches) {
      const parsed = normalizeAuthorToken(match);
      if (parsed) {
        names.push(parsed);
      }
    }
  }

  return dedupeValues(names).slice(0, 12);
}

function scoreTitleCandidate(candidate: string, index: number): number {
  const cleaned = collapseWhitespace(candidate);
  if (!cleaned) {
    return Number.NEGATIVE_INFINITY;
  }

  const words = cleaned.split(/\s+/).filter(Boolean);
  const letters = cleaned.match(/\p{L}/gu)?.length ?? 0;
  const digits = cleaned.match(/\d/g)?.length ?? 0;
  const alphaRatio = cleaned.length > 0 ? letters / cleaned.length : 0;
  const digitRatio = cleaned.length > 0 ? digits / cleaned.length : 0;
  const personNameCount = extractPersonNamesFromText(cleaned).length;

  let score = 0;
  if (cleaned.length >= 24 && cleaned.length <= 190) {
    score += 24;
  } else if (cleaned.length >= 12 && cleaned.length <= 220) {
    score += 10;
  } else {
    score -= 18;
  }

  if (words.length >= 4 && words.length <= 24) {
    score += 10;
  } else {
    score -= 8;
  }

  if (alphaRatio >= 0.65) {
    score += 10;
  }

  if (digitRatio > 0.12) {
    score -= 16;
  }

  if (cleaned.endsWith(".")) {
    score -= 4;
  }

  if (/^[\d.\-]/.test(cleaned)) {
    score -= 16;
  }

  if (containsContactOrUrl(cleaned)) {
    score -= 40;
  }

  if (isLikelySectionHeading(cleaned)) {
    score -= 42;
  }

  if (isLikelyMetadataNoise(cleaned)) {
    score -= 32;
  }

  if (isLikelyAffiliationLine(cleaned)) {
    score -= 36;
  }

  if (personNameCount >= 2) {
    score -= 28;
  }

  score += Math.max(0, 18 - index * 2);
  return score;
}

function extractTitleBlock(lines: string[]): { title?: string; endIndex: number } {
  const boundaryIndex = lines.findIndex((line, index) => index > 0 && isLikelySectionHeading(line));
  const limit = boundaryIndex === -1 ? Math.min(lines.length, 24) : Math.min(boundaryIndex, 24);

  let bestTitle: string | undefined;
  let bestEndIndex = -1;
  let bestScore = Number.NEGATIVE_INFINITY;

  for (let start = 0; start < limit; start += 1) {
    if (isLikelyMetadataNoise(lines[start])) {
      continue;
    }

    let candidate = "";
    for (let end = start; end < Math.min(start + 3, limit); end += 1) {
      const line = lines[end];
      if (end > start && (isLikelySectionHeading(line) || isLikelyMetadataNoise(line) || containsContactOrUrl(line))) {
        break;
      }

      candidate = candidate ? `${candidate} ${line}` : line;
      const score = scoreTitleCandidate(candidate, start) + (end - start) * 2;

      if (score > bestScore) {
        bestScore = score;
        bestTitle = candidate;
        bestEndIndex = end;
      }
    }
  }

  if (!bestTitle || bestScore < 18) {
    return { title: undefined, endIndex: -1 };
  }

  return {
    title: collapseWhitespace(bestTitle).slice(0, 180),
    endIndex: bestEndIndex
  };
}

function extractAuthorLines(lines: string[], titleEndIndex: number): string[] {
  const authorLines: string[] = [];
  const startIndex = Math.max(titleEndIndex + 1, 0);

  for (let index = startIndex; index < Math.min(lines.length, startIndex + 10); index += 1) {
    const line = lines[index];
    if (isLikelySectionHeading(line)) {
      break;
    }
    authorLines.push(line);
  }

  return authorLines;
}

function extractAuthorsFromLines(lines: string[], titleEndIndex: number): string[] {
  const authorLines = extractAuthorLines(lines, titleEndIndex);
  const names: string[] = [];
  let sawAuthorLine = false;

  for (const line of authorLines) {
    const extracted = extractPersonNamesFromText(line);
    if (extracted.length > 0) {
      names.push(...extracted);
      sawAuthorLine = true;
      continue;
    }

    if (sawAuthorLine && (isLikelyAffiliationLine(line) || isLikelyMetadataNoise(line) || line.length > 160)) {
      break;
    }
  }

  if (names.length > 0) {
    return dedupeValues(names).slice(0, 12);
  }

  return extractPersonNamesFromText(authorLines.join("; ")).slice(0, 12);
}

function extractAbstractFromLines(lines: string[]): string | undefined {
  const abstractIndex = lines.findIndex((line) => line.toLowerCase().startsWith("abstract"));
  if (abstractIndex === -1) {
    return undefined;
  }

  const abstractLines: string[] = [];
  for (let index = abstractIndex; index < lines.length; index += 1) {
    const currentLine = index === abstractIndex
      ? lines[index].replace(/^abstract\s*[:\-]?\s*/i, "")
      : lines[index];

    if (index > abstractIndex && /^(keywords?|index terms|introduction|[1i]\.?\s+introduction)\b/i.test(currentLine.toLowerCase())) {
      break;
    }

    abstractLines.push(currentLine);
    if (abstractLines.join(" ").length >= 900) {
      break;
    }
  }

  const abstract = collapseWhitespace(abstractLines.join(" ")).slice(0, 900);
  return abstract || undefined;
}

function chooseBestTitle(metadataTitle: string | undefined, extractedTitle: string | undefined, fallbackText: string): string {
  const normalizedMetadataTitle = collapseWhitespace(metadataTitle ?? "");
  const normalizedExtractedTitle = collapseWhitespace(extractedTitle ?? "");
  const metadataScore = normalizedMetadataTitle ? scoreTitleCandidate(normalizedMetadataTitle, 0) : Number.NEGATIVE_INFINITY;
  const extractedScore = normalizedExtractedTitle ? scoreTitleCandidate(normalizedExtractedTitle, 0) + 4 : Number.NEGATIVE_INFINITY;

  if (extractedScore >= metadataScore && normalizedExtractedTitle) {
    return normalizeTitle(normalizedExtractedTitle, fallbackText);
  }

  return normalizeTitle(normalizedMetadataTitle || normalizedExtractedTitle, fallbackText);
}

function mergeAuthors(primary: string[], secondary: string[]): string[] {
  return dedupeValues([...primary, ...secondary]).slice(0, 12);
}

function normalizeTitle(candidate: string | undefined, fallbackText: string): string {
  const cleaned = collapseWhitespace(candidate ?? "");
  if (!cleaned || cleaned.toLowerCase() === "untitled") {
    const firstMeaningful = getFrontMatterLines(fallbackText).find(
      (line, index) => scoreTitleCandidate(line, index) > 12
    );
    return firstMeaningful?.slice(0, 180) ?? "Untitled Paper";
  }
  return cleaned.slice(0, 180);
}

function extractFromFirstPageText(text: string): { title?: string; authors: string[]; abstract?: string; year?: number } {
  const lines = getFrontMatterLines(text);
  const titleBlock = extractTitleBlock(lines);
  const authors = extractAuthorsFromLines(lines, titleBlock.endIndex);
  const abstract = extractAbstractFromLines(lines);

  return {
    title: titleBlock.title,
    authors,
    abstract,
    year: extractYear(getFrontMatterText(text))
  };
}

function normalizeAuthors(candidate: string | undefined): string[] {
  if (!candidate) {
    return [];
  }

  return extractPersonNamesFromText(candidate);
}

function normalizeDoi(candidate: string | undefined): string | undefined {
  const cleaned = (candidate ?? "")
    .trim()
    .replace(/^https?:\/\/(?:dx\.)?doi\.org\//i, "")
    .replace(/^doi:\s*/i, "")
    .replace(/[),.;]+$/, "");

  return cleaned || undefined;
}

function doiToLink(doi: string | undefined): string | undefined {
  const normalizedDoi = normalizeDoi(doi);
  return normalizedDoi ? `https://doi.org/${normalizedDoi}` : undefined;
}

function sanitizeSingleLineField(candidate: string | undefined): string | undefined {
  const cleaned = (candidate ?? "").replace(/\s+/g, " ").trim();
  return cleaned || undefined;
}

function cleanTitle(value: string | undefined): string | undefined {
  if (!value) return value;
  return hasMarkup(value) ? cleanMarkup(value) || value : value;
}

function cleanAbstract(value: string | undefined): string | undefined {
  if (!value) return value;
  return hasMarkup(value) ? cleanMarkup(value, { keepParagraphs: true }) || value : value;
}

function sanitizeMultilineField(candidate: string | undefined): string | undefined {
  const cleaned = (candidate ?? "").trim();
  return cleaned || undefined;
}

function extractYear(text: string): number | undefined {
  const matches = text.match(/\b(?:19|20)\d{2}\b/g);
  if (!matches) {
    return undefined;
  }

  const maxYear = new Date().getFullYear() + 1;
  for (const token of matches) {
    const year = Number(token);
    if (year >= 1900 && year <= maxYear) {
      return year;
    }
  }

  return undefined;
}

function extractLink(text: string): string | undefined {
  const match = text.match(/https?:\/\/[^\s<>")\]]+/i);
  if (!match) {
    return undefined;
  }

  return sanitizeSingleLineField(match[0].replace(/[),.;]+$/, ""));
}

function extractIsbn(text: string): string | undefined {
  const isbnMatch = text.match(/\b(?:ISBN(?:-1[03])?:?\s*)?((?:97[89][\-\s]?)?[0-9][0-9Xx\-\s]{8,}[0-9Xx])\b/i);
  if (!isbnMatch) {
    return undefined;
  }

  return sanitizeSingleLineField(isbnMatch[1]);
}

function estimateReferenceCount(text: string): number {
  const lowered = text.toLowerCase();
  const referenceIndex = Math.max(lowered.lastIndexOf("\nreferences"), lowered.lastIndexOf("\nbibliography"));
  if (referenceIndex === -1) {
    return 0;
  }

  const tail = text.slice(referenceIndex);
  const numberedRefs = tail.match(/\n\s*(\[\d+\]|\d+\.)\s+/g)?.length ?? 0;
  const yearPatternRefs = tail.match(/\([12][0-9]{3}[a-z]?\)/g)?.length ?? 0;
  return Math.max(numberedRefs, Math.min(yearPatternRefs, 500));
}

function extractDoi(text: string): string | undefined {
  const doiMatch = text.match(/10\.\d{4,9}\/[-._;()/:A-Z0-9]+/i);
  return normalizeDoi(doiMatch?.[0]);
}

type CrossrefEnrichment = Partial<
  Pick<PaperRecord, "title" | "authors" | "link" | "doi" | "isbn" | "year" | "abstract" | "publisher" | "catalogue" | "issue" | "pages" | "series">
>;

async function enrichFromCrossref(doi?: string): Promise<CrossrefEnrichment> {
  const normalizedDoi = normalizeDoi(doi);
  if (!normalizedDoi) {
    return {};
  }

  try {
    const response = await fetch(`https://api.crossref.org/works/${encodeURIComponent(normalizedDoi)}`);
    if (!response.ok) {
      return {};
    }

    const payload = (await response.json()) as {
      message?: {
        title?: string[];
        author?: Array<{ given?: string; family?: string }>;
        issued?: { "date-parts"?: number[][] };
        URL?: string;
        DOI?: string;
        abstract?: string;
        publisher?: string;
        issue?: string;
        page?: string;
        ISBN?: string[];
        "container-title"?: string[];
        "short-container-title"?: string[];
      };
    };

    const message = payload.message;
    if (!message) {
      return {};
    }

    const authors = (message.author ?? [])
      .map((author) => `${author.given ?? ""} ${author.family ?? ""}`.trim())
      .filter((author) => author.length > 0)
      .slice(0, 12);

    return {
      title: sanitizeSingleLineField(cleanMarkup(message.title?.[0])),
      authors,
      link: sanitizeSingleLineField(message.URL),
      doi: normalizeDoi(message.DOI),
      isbn: sanitizeSingleLineField(message.ISBN?.[0]),
      year: message.issued?.["date-parts"]?.[0]?.[0],
      abstract: sanitizeMultilineField(cleanMarkup(message.abstract, { keepParagraphs: true })),
      publisher: sanitizeSingleLineField(message.publisher),
      catalogue: sanitizeSingleLineField(message["container-title"]?.[0]),
      issue: sanitizeSingleLineField(message.issue),
      pages: sanitizeSingleLineField(message.page),
      series:
        sanitizeSingleLineField(message["short-container-title"]?.[0]) ??
        sanitizeSingleLineField(message["container-title"]?.[0])
    };
  } catch {
    return {};
  }
}

type CitationMetadata = {
  title: string;
  authors: string[];
  year?: number;
  link?: string;
  doi?: string;
  isbn?: string;
  publisher?: string;
  catalogue?: string;
  issue?: string;
  pages?: string;
  series?: string;
};

function escapeBibtexValue(value: string): string {
  return value
    .replace(/\\/g, "\\\\")
    .replace(/{/g, "\\{")
    .replace(/}/g, "\\}");
}

function createBibtexKey(title: string, authors: string[], year?: number): string {
  const authorToken =
    authors[0]
      ?.split(/\s+/)
      .filter(Boolean)
      .pop()
      ?.replace(/[^A-Za-z0-9]/g, "")
      .toLowerCase() ?? "paper";

  const yearToken = year ? String(year) : "noyear";
  const titleToken =
    title
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, "")
      .slice(0, 18) || "untitled";

  return `${authorToken}${yearToken}${titleToken}`;
}

function buildBibtexCitation(metadata: CitationMetadata): string | undefined {
  const title = sanitizeSingleLineField(metadata.title);
  if (!title) {
    return undefined;
  }

  const lines: string[] = [];
  lines.push(`@article{${createBibtexKey(title, metadata.authors, metadata.year)},`);
  lines.push(`  title = {${escapeBibtexValue(title)}},`);

  if (metadata.authors.length > 0) {
    lines.push(`  author = {${escapeBibtexValue(metadata.authors.join(" and "))}},`);
  }

  if (metadata.year) {
    lines.push(`  year = {${metadata.year}},`);
  }

  if (metadata.catalogue) {
    lines.push(`  journal = {${escapeBibtexValue(metadata.catalogue)}},`);
  }

  if (metadata.publisher) {
    lines.push(`  publisher = {${escapeBibtexValue(metadata.publisher)}},`);
  }

  if (metadata.issue) {
    lines.push(`  number = {${escapeBibtexValue(metadata.issue)}},`);
  }

  if (metadata.pages) {
    lines.push(`  pages = {${escapeBibtexValue(metadata.pages)}},`);
  }

  if (metadata.series) {
    lines.push(`  series = {${escapeBibtexValue(metadata.series)}},`);
  }

  if (metadata.doi) {
    lines.push(`  doi = {${escapeBibtexValue(metadata.doi)}},`);
  }

  if (metadata.link) {
    lines.push(`  url = {${escapeBibtexValue(metadata.link)}},`);
  }

  if (metadata.isbn) {
    lines.push(`  isbn = {${escapeBibtexValue(metadata.isbn)}},`);
  }

  lines.push("}");
  return lines.join("\n");
}

async function fetchBibtexFromDoi(doi?: string): Promise<string | undefined> {
  const normalizedDoi = normalizeDoi(doi);
  if (!normalizedDoi) {
    return undefined;
  }

  try {
    const responses = await Promise.allSettled([
      fetch(`https://doi.org/${encodeURIComponent(normalizedDoi)}`, {
        headers: {
          Accept: "application/x-bibtex; charset=utf-8"
        },
        redirect: "follow"
      }),
      fetch(`https://api.crossref.org/works/${encodeURIComponent(normalizedDoi)}/transform/application/x-bibtex`, {
        headers: {
          Accept: "application/x-bibtex"
        }
      })
    ]);

    for (const response of responses) {
      if (response.status !== "fulfilled" || !response.value.ok) {
        continue;
      }

      const bibtex = (await response.value.text()).trim();
      if (bibtex.startsWith("@")) {
        return bibtex;
      }
    }
  } catch {
    return undefined;
  }

  return undefined;
}

function buildArxivBibtexCitation(arxivId: string, metadata: {
  title: string;
  authors: string[];
  year?: number;
  link?: string;
  doi?: string;
  primaryClass?: string;
  journalReference?: string;
}): string | undefined {
  const title = sanitizeSingleLineField(metadata.title);
  if (!title) {
    return undefined;
  }

  const lines: string[] = [];
  lines.push(`@misc{${createBibtexKey(title, metadata.authors, metadata.year)},`);
  lines.push(`  title = {${escapeBibtexValue(title)}},`);

  if (metadata.authors.length > 0) {
    lines.push(`  author = {${escapeBibtexValue(metadata.authors.join(" and "))}},`);
  }

  if (metadata.year) {
    lines.push(`  year = {${metadata.year}},`);
  }

  lines.push(`  eprint = {${escapeBibtexValue(arxivId)}},`);
  lines.push("  archivePrefix = {arXiv},");

  if (metadata.primaryClass) {
    lines.push(`  primaryClass = {${escapeBibtexValue(metadata.primaryClass)}},`);
  }

  if (metadata.doi) {
    lines.push(`  doi = {${escapeBibtexValue(metadata.doi)}},`);
  }

  if (metadata.link) {
    lines.push(`  url = {${escapeBibtexValue(metadata.link)}},`);
  }

  if (metadata.journalReference) {
    lines.push(`  note = {${escapeBibtexValue(metadata.journalReference)}},`);
  }

  lines.push("}");
  return lines.join("\n");
}

async function parsePdfMetadata(sourcePath: string): Promise<Omit<PaperRecord, "id" | "localPath" | "sourcePath" | "importedAt" | "categoryId" | "views" | "timeSpentSeconds" | "lastOpenedAt" | "readingProgress">> {
  const buffer = await fs.readFile(sourcePath);
  let info: Record<string, string> = {};
  let text = "";

  try {
    const parsed = (await pdfParse(buffer)) as {
      text?: string;
      info?: Record<string, string>;
    };
    info = parsed.info ?? {};
    text = parsed.text ?? "";
  } catch (error) {
    console.warn("Failed to parse PDF metadata:", error);
  }

  if (!text.trim() && !info.Title && !info.Author) {
    throw new Error("Unable to parse PDF metadata. The PDF may be encrypted, corrupted, or image-based (scanned).");
  }

  const extracted = extractFromFirstPageText(text);
  const title = chooseBestTitle(info.Title, extracted.title, text);
  const authors = normalizeAuthors(info.Author);
  const doi = normalizeDoi(extractDoi(`${text}\n${info.Subject ?? ""}\n${info.DOI ?? ""}`));
  const referenceEstimate = estimateReferenceCount(text);
  const crossref = await enrichFromCrossref(doi);
  const yearFromText = extractYear(`${info.CreationDate ?? ""}\n${text.slice(0, 4000)}`);

  const finalAuthors = crossref.authors?.length
    ? crossref.authors
    : mergeAuthors(authors, extracted.authors);

  const finalTitle = normalizeTitle(crossref.title ?? title, text);
  const finalDoi = normalizeDoi(crossref.doi ?? doi);
  const finalLink =
    sanitizeSingleLineField(crossref.link) ??
    extractLink(`${info.Subject ?? ""}\n${text.slice(0, 4000)}`) ??
    doiToLink(finalDoi);
  const finalYear = crossref.year ?? extracted.year ?? yearFromText;
  const finalAbstract = sanitizeMultilineField(crossref.abstract ?? extracted.abstract);
  const finalIsbn = sanitizeSingleLineField(crossref.isbn ?? extractIsbn(`${info.Subject ?? ""}\n${text.slice(0, 5000)}`));
  const finalPublisher = sanitizeSingleLineField(crossref.publisher);
  const finalCatalogue = sanitizeSingleLineField(crossref.catalogue);
  const finalIssue = sanitizeSingleLineField(crossref.issue);
  const finalPages = sanitizeSingleLineField(crossref.pages);
  const finalSeries = sanitizeSingleLineField(crossref.series);
  const generatedBibtex = buildBibtexCitation({
    title: finalTitle,
    authors: finalAuthors,
    year: finalYear,
    link: finalLink,
    doi: finalDoi,
    isbn: finalIsbn,
    publisher: finalPublisher,
    catalogue: finalCatalogue,
    issue: finalIssue,
    pages: finalPages,
    series: finalSeries
  });
  const citationBibtex =
    sanitizeMultilineField(await fetchBibtexFromDoi(finalDoi)) ?? sanitizeMultilineField(generatedBibtex);

  return {
    title: finalTitle,
    authors: finalAuthors,
    link: finalLink,
    doi: finalDoi,
    isbn: finalIsbn,
    year: finalYear,
    abstract: finalAbstract,
    publisher: finalPublisher,
    catalogue: finalCatalogue,
    issue: finalIssue,
    pages: finalPages,
    series: finalSeries,
    citationBibtex,
    summary: finalAbstract ?? "",
    rawText: text.slice(0, 14000),
    referenceEstimate
  };
}

function fallbackMetadataUnavailable(): Omit<PaperRecord, "id" | "localPath" | "sourcePath" | "importedAt" | "categoryId" | "views" | "timeSpentSeconds" | "lastOpenedAt" | "readingProgress"> {
  return {
    title: "Untitled Paper",
    authors: [],
    link: undefined,
    doi: undefined,
    isbn: undefined,
    year: undefined,
    abstract: "PDF imported, but metadata parsing was unavailable for this file.",
    publisher: undefined,
    catalogue: undefined,
    issue: undefined,
    pages: undefined,
    series: undefined,
    citationBibtex: undefined,
    summary: "PDF imported, but metadata parsing was unavailable for this file.",
    rawText: "",
    referenceEstimate: 0
  };
}

// Shapes a record for the renderer. rawText (full extracted PDF text) is only needed by
// search/AI in the main process, so it is left out to keep IPC payloads small.
function withPdfUrl(paper: PaperRecord) {
  const { rawText: _rawText, ...rest } = paper;
  return {
    ...rest,
    pdfUrl: paper.localPath ? pathToFileURL(paper.localPath).toString() : ""
  };
}

function decodeUriPath(input: string): string {
  if (!input.startsWith("file://")) {
    return input;
  }

  const url = new URL(input);
  return decodeURIComponent(url.pathname);
}

function abstractFromInvertedIndex(invertedIndex?: Record<string, number[]>): string {
  if (!invertedIndex) {
    return "";
  }

  const byPosition: Array<{ word: string; position: number }> = [];
  for (const [word, positions] of Object.entries(invertedIndex)) {
    for (const position of positions) {
      byPosition.push({ word, position });
    }
  }

  byPosition.sort((a, b) => a.position - b.position);
  return byPosition
    .slice(0, 120)
    .map((entry) => entry.word)
    .join(" ");
}

async function searchOpenAlex(query: string): Promise<ScholarlyResult[]> {
  const url = `https://api.openalex.org/works?search=${encodeURIComponent(query)}&per-page=15`;
  const response = await fetch(url);
  if (!response.ok) {
    return [];
  }

  const payload = (await response.json()) as {
    results?: Array<{
      id: string;
      title?: string;
      publication_year?: number;
      primary_location?: { landing_page_url?: string };
      authorships?: Array<{ author?: { display_name?: string } }>;
      abstract_inverted_index?: Record<string, number[]>;
    }>;
  };

  return (payload.results ?? []).map((work) => ({
    id: work.id,
    title: work.title ?? "Untitled",
    authors: (work.authorships ?? [])
      .map((auth) => auth.author?.display_name ?? "")
      .filter((name) => name.length > 0)
      .slice(0, 6),
    year: work.publication_year,
    source: "OpenAlex",
    url: work.primary_location?.landing_page_url,
    abstract: abstractFromInvertedIndex(work.abstract_inverted_index)
  }));
}

async function searchCrossref(query: string): Promise<ScholarlyResult[]> {
  const url = `https://api.crossref.org/works?rows=15&query.bibliographic=${encodeURIComponent(query)}`;
  const response = await fetch(url);
  if (!response.ok) {
    return [];
  }

  const payload = (await response.json()) as {
    message?: {
      items?: Array<{
        DOI?: string;
        title?: string[];
        author?: Array<{ given?: string; family?: string }>;
        issued?: { "date-parts"?: number[][] };
        URL?: string;
      }>;
    };
  };

  return (payload.message?.items ?? []).map((item) => ({
    id: item.DOI ?? randomUUID(),
    title: item.title?.[0] ?? "Untitled",
    authors: (item.author ?? [])
      .map((author) => `${author.given ?? ""} ${author.family ?? ""}`.trim())
      .filter((name) => name.length > 0)
      .slice(0, 6),
    year: item.issued?.["date-parts"]?.[0]?.[0],
    source: "Crossref",
    url: item.URL
  }));
}

async function searchScholarly(query: string): Promise<ScholarlyResult[]> {
  if (!query.trim()) {
    return [];
  }

  const [openAlex, crossref] = await Promise.all([searchOpenAlex(query), searchCrossref(query)]);
  return [...openAlex, ...crossref].slice(0, 25);
}

// Used by saved "topic" searches to count new results: the newest papers (last 90 days)
// from arXiv, PubMed and OpenAlex.
async function discoveryFeed(topic: string): Promise<DiscoveryItem[]> {
  const normalizedTopic = topic.trim() || "machine learning";
  const { papers } = await discoverLatest({ topics: [normalizedTopic], sinceDays: 90 });
  return papers.slice(0, 40).map((item) => ({
    id: item.id,
    title: item.title,
    authors: item.authors,
    year: item.year,
    topic: normalizedTopic,
    source: "OpenAlex",
    url: item.url
  }));
}

async function searchLibrary(query: string, mode: LibrarySearchMode = "fulltext"): Promise<LibrarySearchResult[]> {
  const state = await readStore();
  const notes = await listAllNoteRecords();
  const highlights = Object.entries(state.highlights).flatMap(([paperId, items]) =>
    items.map((item) => ({
      paperId,
      text: extractHighlightText(item)
    }))
  );

  return buildLibrarySearchResults(
    query,
    state.papers,
    notes,
    highlights,
    mode
  );
}

async function listDuplicateGroups(): Promise<DuplicateGroup[]> {
  const state = await readStore();
  return buildDuplicateGroups(state.papers);
}

function mergeHighlightLists(current: SavedHighlight[], incoming: SavedHighlight[]): SavedHighlight[] {
  const byId = new Map<string, SavedHighlight>();
  for (const item of [...current, ...incoming]) {
    byId.set(item.id, item);
  }
  return [...byId.values()].sort((left, right) => right.createdAt.localeCompare(left.createdAt));
}

async function mergeDuplicateGroup(
  canonicalPaperId: string,
  duplicatePaperIds: string[],
  patch?: PaperPatch
) {
  const state = await readStore();
  const duplicateSet = new Set(duplicatePaperIds.filter((paperId) => paperId !== canonicalPaperId));
  const canonical = state.papers.find((paper) => paper.id === canonicalPaperId);
  if (!canonical) {
    throw new Error("Canonical paper not found.");
  }

  const duplicates = state.papers.filter((paper) => duplicateSet.has(paper.id));
  if (!duplicates.length) {
    return withPdfUrl(canonical);
  }

  const suggested = buildDuplicateGroups([canonical, ...duplicates])
    .find((group) => group.paperIds.includes(canonicalPaperId))
    ?.suggestion;

  const merged: PaperRecord = {
    ...canonical,
    title: patch?.title ?? suggested?.title ?? canonical.title,
    authors: patch?.authors ?? suggested?.authors ?? canonical.authors,
    doi: patch?.doi ?? suggested?.doi ?? canonical.doi,
    year: patch?.year ?? suggested?.year ?? canonical.year,
    abstract: patch?.abstract ?? suggested?.abstract ?? canonical.abstract,
    summary: patch?.summary ?? patch?.abstract ?? suggested?.abstract ?? canonical.summary,
    link: patch?.link ?? suggested?.link ?? canonical.link,
    publisher: patch?.publisher ?? suggested?.publisher ?? canonical.publisher,
    catalogue: patch?.catalogue ?? suggested?.catalogue ?? canonical.catalogue,
    citationBibtex: patch?.citationBibtex ?? suggested?.citationBibtex ?? canonical.citationBibtex,
    views: canonical.views + duplicates.reduce((sum, paper) => sum + paper.views, 0),
    timeSpentSeconds: canonical.timeSpentSeconds + duplicates.reduce((sum, paper) => sum + paper.timeSpentSeconds, 0),
    readingProgress: Math.max(canonical.readingProgress, ...duplicates.map((paper) => paper.readingProgress)),
    referenceEstimate: Math.max(canonical.referenceEstimate, ...duplicates.map((paper) => paper.referenceEstimate))
  };

  for (const duplicate of duplicates) {
    const mergedHighlights = mergeHighlightLists(
      state.highlights[canonicalPaperId] ?? [],
      state.highlights[duplicate.id] ?? []
    );
    state.highlights[canonicalPaperId] = mergedHighlights;
    delete state.highlights[duplicate.id];

    try {
      if (duplicate.localPath && duplicate.localPath !== canonical.localPath) {
        await removeSavedPdf(duplicate.localPath);
      }
    } catch {
      // Ignore missing duplicate files during merge cleanup.
    }
  }

  state.projects = state.projects.map((project) => ({
    ...project,
    paperIds: Array.from(new Set(project.paperIds.map((paperId) =>
      duplicateSet.has(paperId) ? canonicalPaperId : paperId
    )))
  }));

  state.papers = state.papers
    .filter((paper) => !duplicateSet.has(paper.id))
    .map((paper) => paper.id === canonicalPaperId ? merged : paper);

  await writeStore(state);
  return withPdfUrl(merged);
}

async function getCitationGraph(paperId: string): Promise<CitationGraph> {
  const state = await readStore();
  return buildCitationGraph(state.papers, paperId);
}

async function getNoteLinkGraph(folder: string, fileName: string): Promise<NoteLinkGraph> {
  const notes = await listAllNoteRecords();
  const current = notes.find((note) => note.folder === folder && note.fileName === fileName);
  if (!current) {
    return { links: [], backlinks: [] };
  }

  const state = await readStore();
  return buildNoteLinkGraph(folder, fileName, current.content, notes, state.papers);
}

function paperToBibtex(paper: PaperRecord): string {
  return paper.citationBibtex
    ?? buildBibtexCitation({
      title: paper.title,
      authors: paper.authors,
      year: paper.year,
      link: paper.link,
      doi: paper.doi,
      isbn: paper.isbn,
      publisher: paper.publisher,
      catalogue: paper.catalogue,
      issue: paper.issue,
      pages: paper.pages,
      series: paper.series
    })
    ?? `@misc{${createHash("sha1").update(paper.title).digest("hex").slice(0, 12)},\n  title = {${paper.title}}\n}`;
}

async function exportCitations(paperIds: string[], format: "bibtex" | "ris"): Promise<string> {
  const state = await readStore();
  const selected = state.papers.filter((paper) => paperIds.includes(paper.id));
  if (!selected.length) {
    throw new Error("Select at least one paper to export.");
  }

  return format === "bibtex"
    ? selected.map((paper) => paperToBibtex(paper)).join("\n\n")
    : selected.map((paper) => buildRisCitation(paper)).join("\n\n");
}

async function saveCitationsToFile(paperIds: string[], format: "bibtex" | "ris"): Promise<string | null> {
  const content = await exportCitations(paperIds, format);
  const result = await dialog.showSaveDialog({
    title: "Save citations",
    defaultPath: `researchhub-citations.${format === "bibtex" ? "bib" : "ris"}`,
    filters: [
      {
        name: format === "bibtex" ? "BibTeX" : "RIS",
        extensions: [format === "bibtex" ? "bib" : "ris"]
      }
    ]
  });

  if (result.canceled || !result.filePath) {
    return null;
  }

  await fs.writeFile(result.filePath, content, "utf-8");
  return result.filePath;
}

async function copyText(text: string): Promise<void> {
  clipboard.writeText(text);
}

async function listProjects() {
  const state = await readStore();
  return state.projects;
}

async function createProject(name: string, description?: string) {
  const state = await readStore();
  const trimmedName = name.trim();
  if (!trimmedName) {
    throw new Error("Project name cannot be empty.");
  }

  state.projects.unshift({
    id: randomUUID(),
    name: trimmedName,
    description: description?.trim() || undefined,
    color: PROJECT_COLOR_PALETTE[state.projects.length % PROJECT_COLOR_PALETTE.length],
    paperIds: [],
    noteLinks: [],
    tasks: [],
    createdAt: new Date().toISOString(),
    updatedAt: new Date().toISOString()
  });
  await writeStore(state);
  return state.projects;
}

async function updateProject(projectId: string, patch: Partial<ProjectRecord>) {
  const state = await readStore();
  state.projects = state.projects.map((project) => project.id === projectId ? {
    ...project,
    ...patch,
    updatedAt: new Date().toISOString()
  } : project);
  await writeStore(state);
  return state.projects;
}

async function deleteProject(projectId: string) {
  const state = await readStore();
  state.projects = state.projects.filter((project) => project.id !== projectId);
  await writeStore(state);
  return state.projects;
}

async function addPaperToProject(projectId: string, paperId: string) {
  const state = await readStore();
  state.projects = state.projects.map((project) => project.id === projectId ? {
    ...project,
    paperIds: Array.from(new Set([...project.paperIds, paperId])),
    updatedAt: new Date().toISOString()
  } : project);
  await writeStore(state);
  return state.projects;
}

async function removePaperFromProject(projectId: string, paperId: string) {
  const state = await readStore();
  state.projects = state.projects.map((project) => project.id === projectId ? {
    ...project,
    paperIds: project.paperIds.filter((id) => id !== paperId),
    tasks: project.tasks.map((task) => ({
      ...task,
      linkedPaperIds: task.linkedPaperIds.filter((id) => id !== paperId)
    })),
    updatedAt: new Date().toISOString()
  } : project);
  await writeStore(state);
  return state.projects;
}

async function addNoteToProject(projectId: string, folder: string, fileName: string) {
  const state = await readStore();
  state.projects = state.projects.map((project) => project.id === projectId ? {
    ...project,
    noteLinks: project.noteLinks.some((link) => link.folder === folder && link.fileName === fileName)
      ? project.noteLinks
      : [...project.noteLinks, { folder, fileName }],
    updatedAt: new Date().toISOString()
  } : project);
  await writeStore(state);
  return state.projects;
}

async function removeNoteFromProject(projectId: string, folder: string, fileName: string) {
  const state = await readStore();
  state.projects = state.projects.map((project) => project.id === projectId ? {
    ...project,
    noteLinks: project.noteLinks.filter((link) => !(link.folder === folder && link.fileName === fileName)),
    updatedAt: new Date().toISOString()
  } : project);
  await writeStore(state);
  return state.projects;
}

async function createProjectTask(projectId: string, title: string, linkedPaperIds: string[] = [], dueAt?: string) {
  const state = await readStore();
  state.projects = state.projects.map((project) => project.id === projectId ? {
    ...project,
    tasks: [{
      id: randomUUID(),
      title: title.trim(),
      completed: false,
      linkedPaperIds,
      dueAt,
      createdAt: new Date().toISOString()
    }, ...project.tasks],
    updatedAt: new Date().toISOString()
  } : project);
  await writeStore(state);
  return state.projects;
}

async function updateProjectTask(projectId: string, taskId: string, patch: Partial<ProjectTask>) {
  const state = await readStore();
  state.projects = state.projects.map((project) => project.id === projectId ? {
    ...project,
    tasks: project.tasks.map((task) => task.id === taskId ? {
      ...task,
      ...patch
    } : task),
    updatedAt: new Date().toISOString()
  } : project);
  await writeStore(state);
  return state.projects;
}

async function deleteProjectTask(projectId: string, taskId: string) {
  const state = await readStore();
  state.projects = state.projects.map((project) => project.id === projectId ? {
    ...project,
    tasks: project.tasks.filter((task) => task.id !== taskId),
    updatedAt: new Date().toISOString()
  } : project);
  await writeStore(state);
  return state.projects;
}

async function listSavedSearches() {
  const state = await readStore();
  return state.savedSearches;
}

async function runSavedSearch(search: SavedSearch): Promise<string[]> {
  switch (search.mode) {
    case "library":
      return (await searchLibrary(search.query, "fulltext")).map((result) => result.id);
    case "semantic":
      return (await searchLibrary(search.query, "semantic")).map((result) => result.id);
    case "scholarly":
      return (await searchScholarly(search.query)).map((result) => result.id);
    case "discovery":
      return (await discoveryFeed(search.query)).map((result) => result.id);
    default:
      return [];
  }
}

async function createSavedSearch(name: string, query: string, mode: SavedSearch["mode"]) {
  const state = await readStore();
  state.savedSearches.unshift({
    id: randomUUID(),
    name: name.trim() || query.trim(),
    query: query.trim(),
    mode,
    alertCount: 0,
    lastResultIds: [],
    createdAt: new Date().toISOString()
  });
  await writeStore(state);
  return state.savedSearches;
}

async function refreshSavedSearch(savedSearchId: string) {
  const state = await readStore();
  const nextSavedSearches: SavedSearch[] = [];

  for (const savedSearch of state.savedSearches) {
    if (savedSearch.id !== savedSearchId) {
      nextSavedSearches.push(savedSearch);
      continue;
    }

    const resultIds = await runSavedSearch(savedSearch);
    const previous = new Set(savedSearch.lastResultIds);
    const alertCount = resultIds.filter((resultId) => !previous.has(resultId)).length;

    nextSavedSearches.push({
      ...savedSearch,
      alertCount,
      lastResultIds: resultIds,
      lastRunAt: new Date().toISOString()
    });
  }

  state.savedSearches = nextSavedSearches;
  await writeStore(state);
  return state.savedSearches;
}

async function deleteSavedSearch(savedSearchId: string) {
  const state = await readStore();
  state.savedSearches = state.savedSearches.filter((savedSearch) => savedSearch.id !== savedSearchId);
  await writeStore(state);
  return state.savedSearches;
}

async function listWatchFolders() {
  const state = await readStore();
  return state.watchFolders;
}

async function pickFolder(): Promise<string | null> {
  const result = await dialog.showOpenDialog({
    properties: ["openDirectory"]
  });
  return result.canceled ? null : result.filePaths[0] ?? null;
}

async function importExistingPdfsFromFolder(watchFolderId: string) {
  const state = await readStore();
  const watchFolder = state.watchFolders.find((entry) => entry.id === watchFolderId);
  if (!watchFolder || !watchFolder.active) {
    return;
  }

  const entries = await fs.readdir(watchFolder.folderPath, { withFileTypes: true }).catch(() => []);
  let importedCount = 0;

  for (const entry of entries) {
    if (!entry.isFile() || !entry.name.toLowerCase().endsWith(".pdf")) {
      continue;
    }

    const fullPath = path.join(watchFolder.folderPath, entry.name);
    const existed = state.papers.some((paper) => path.resolve(paper.sourcePath) === path.resolve(fullPath));
    await importPdf(fullPath);
    if (!existed) {
      importedCount += 1;
    }
  }

  if (!importedCount) {
    return;
  }

  const latestState = await readStore();
  latestState.watchFolders = latestState.watchFolders.map((entry) => entry.id === watchFolderId ? {
    ...entry,
    importedCount: entry.importedCount + importedCount,
    lastImportedAt: new Date().toISOString()
  } : entry);
  await writeStore(latestState);
  mainWindow?.webContents.send("papers-updated");
}

async function syncWatchFolders() {
  const state = await readStore();
  const activeIds = new Set(state.watchFolders.filter((entry) => entry.active).map((entry) => entry.id));

  for (const [watcherId, watcher] of watchFolderWatchers.entries()) {
    if (activeIds.has(watcherId)) {
      continue;
    }

    watcher.close();
    watchFolderWatchers.delete(watcherId);
  }

  for (const entry of state.watchFolders.filter((watchFolder) => watchFolder.active)) {
    if (watchFolderWatchers.has(entry.id)) {
      continue;
    }

    try {
      const watcher = watchFs(entry.folderPath, () => {
        void importExistingPdfsFromFolder(entry.id);
      });
      watchFolderWatchers.set(entry.id, watcher);
    } catch {
      // Ignore unavailable folders; the record remains so the user can fix it.
    }
  }
}

async function addWatchFolder(folderPath: string) {
  const state = await readStore();
  const normalizedPath = path.resolve(folderPath);
  if (!normalizedPath) {
    throw new Error("Folder path is required.");
  }

  if (state.watchFolders.some((entry) => path.resolve(entry.folderPath) === normalizedPath)) {
    return state.watchFolders;
  }

  state.watchFolders.push({
    id: randomUUID(),
    folderPath: normalizedPath,
    active: true,
    importedCount: 0,
    createdAt: new Date().toISOString()
  });
  await writeStore(state);
  await syncWatchFolders();
  await importExistingPdfsFromFolder(state.watchFolders[state.watchFolders.length - 1].id);
  return (await readStore()).watchFolders;
}

async function removeWatchFolder(watchFolderId: string) {
  const state = await readStore();
  state.watchFolders = state.watchFolders.filter((entry) => entry.id !== watchFolderId);
  await writeStore(state);

  const watcher = watchFolderWatchers.get(watchFolderId);
  if (watcher) {
    watcher.close();
    watchFolderWatchers.delete(watchFolderId);
  }

  return state.watchFolders;
}

/* ── Delete all papers and data ─────────────────────────────────── */

// Entries in userData that belong to the library. Chromium's own files (Local Storage,
// caches, cookies) and the .legacy-data-imported marker are left alone.
function isLibraryDataEntry(name: string): boolean {
  return (
    name === "papers" ||
    name === "notebooks" ||
    name.startsWith("researchhub-data") || // store, its .tmp files and earlier .corrupt/.pre-legacy backups
    name.startsWith("researchhub.db") || // SQLite file from early versions
    name.startsWith("ResearchHub library (deleted") // left behind if an earlier reset was interrupted
  );
}

function localStampForFileName(date = new Date()): string {
  const pad = (value: number) => String(value).padStart(2, "0");
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())} ${pad(date.getHours())}.${pad(date.getMinutes())}.${pad(date.getSeconds())}`;
}

async function countFiles(dir: string, extension: string): Promise<number> {
  let count = 0;
  const entries = await fs.readdir(dir, { withFileTypes: true }).catch(() => []);
  for (const entry of entries) {
    if (entry.isDirectory()) count += await countFiles(path.join(dir, entry.name), extension);
    else if (entry.name.toLowerCase().endsWith(extension)) count += 1;
  }
  return count;
}

/**
 * Moves every library file (store, PDFs, notebooks, old backups) into one dated folder and
 * sends that folder to the macOS Trash, so a reset can be undone until the Trash is emptied.
 * If the Trash refuses, everything is moved back and nothing is lost.
 */
async function resetLibrary(): Promise<{ trashedFolder: string | null; itemCount: number }> {
  return withStoreLock(async () => {
    await storeWriteQueue;
    // Stop watch folders first so they can't import into the emptied library.
    for (const watcher of watchFolderWatchers.values()) watcher.close();
    watchFolderWatchers.clear();

    const root = getDataRoot();
    const names = (await fs.readdir(root)).filter(isLibraryDataEntry);
    const folderName = `ResearchHub library (deleted ${localStampForFileName()})`;
    const staging = path.join(root, folderName);
    const moved: string[] = [];

    if (names.length) {
      await fs.mkdir(staging);
      try {
        for (const name of names) {
          await fs.rename(path.join(root, name), path.join(staging, name));
          moved.push(name);
        }
        await shell.trashItem(staging);
      } catch (error) {
        for (const name of moved) {
          await fs.rename(path.join(staging, name), path.join(root, name)).catch(() => undefined);
        }
        await fs.rmdir(staging).catch(() => undefined);
        await syncWatchFolders().catch(() => undefined);
        const reason = error instanceof Error ? error.message : String(error);
        throw new Error(`Couldn't move your library to the Trash, so nothing was deleted. (${reason})`);
      }
    }

    // Keep the one-time legacy import from bringing old papers back on the next launch.
    const markerPath = path.join(root, ".legacy-data-imported");
    if (!(await pathExists(markerPath))) {
      await fs.writeFile(markerPath, JSON.stringify({ libraryResetAt: new Date().toISOString() }, null, 2), "utf-8");
    }
    await fs.mkdir(getPapersDir(), { recursive: true });
    await ensureNotesRoot();
    console.log(`[Store] Library reset; moved ${moved.length} items to the Trash as "${folderName}"`);
    return { trashedFolder: moved.length ? folderName : null, itemCount: moved.length };
  });
}

type BackupPayload = {
  version: 1;
  createdAt: string;
  store: StoreShape;
  notes: Array<{
    folder: string;
    fileName: string;
    content: string;
  }>;
  pdfs: Array<{
    paperId: string;
    contentBase64: string;
  }>;
};

async function buildBackupPayload(): Promise<BackupPayload> {
  const store = await readStore();
  const notes = await listAllNoteRecords();
  const pdfs: BackupPayload["pdfs"] = [];

  for (const paper of store.papers) {
    if (!paper.localPath || !(await pathExists(paper.localPath))) {
      continue;
    }

    const pdfBuffer = await fs.readFile(paper.localPath);
    pdfs.push({
      paperId: paper.id,
      contentBase64: pdfBuffer.toString("base64")
    });
  }

  return {
    version: 1,
    createdAt: new Date().toISOString(),
    store,
    notes: notes.map((note) => ({
      folder: note.folder,
      fileName: note.fileName,
      content: note.content
    })),
    pdfs
  };
}

function encryptBackupPayload(buffer: Buffer, passphrase?: string): Buffer {
  if (!passphrase) {
    return Buffer.concat([Buffer.from("RHB0"), buffer]);
  }

  const salt = randomBytes(16);
  const iv = randomBytes(12);
  const key = scryptSync(passphrase, salt, 32);
  const cipher = createCipheriv("aes-256-gcm", key, iv);
  const encrypted = Buffer.concat([cipher.update(buffer), cipher.final()]);
  const tag = cipher.getAuthTag();
  return Buffer.concat([Buffer.from("RHB1"), salt, iv, tag, encrypted]);
}

function decryptBackupPayload(buffer: Buffer, passphrase?: string): Buffer {
  const header = buffer.subarray(0, 4).toString("utf-8");
  if (header === "RHB0") {
    return buffer.subarray(4);
  }

  if (header !== "RHB1") {
    throw new Error("Unsupported backup format.");
  }

  if (!passphrase) {
    throw new Error("This backup is encrypted. Provide the backup passphrase.");
  }

  const salt = buffer.subarray(4, 20);
  const iv = buffer.subarray(20, 32);
  const tag = buffer.subarray(32, 48);
  const encrypted = buffer.subarray(48);
  const key = scryptSync(passphrase, salt, 32);
  const decipher = createDecipheriv("aes-256-gcm", key, iv);
  decipher.setAuthTag(tag);
  return Buffer.concat([decipher.update(encrypted), decipher.final()]);
}

async function createBackup(passphrase?: string): Promise<string | null> {
  const result = await dialog.showSaveDialog({
    title: "Create ResearchHub backup",
    defaultPath: `researchhub-backup-${new Date().toISOString().slice(0, 10)}.rhub`,
    filters: [{ name: "ResearchHub Backup", extensions: ["rhub"] }]
  });

  if (result.canceled || !result.filePath) {
    return null;
  }

  const payload = await buildBackupPayload();
  const compressed = gzipSync(Buffer.from(JSON.stringify(payload), "utf-8"));
  const encrypted = encryptBackupPayload(compressed, passphrase?.trim() || undefined);
  await fs.writeFile(result.filePath, encrypted);
  return result.filePath;
}

async function restoreBackup(passphrase?: string): Promise<boolean> {
  const result = await dialog.showOpenDialog({
    title: "Restore ResearchHub backup",
    properties: ["openFile"],
    filters: [{ name: "ResearchHub Backup", extensions: ["rhub"] }]
  });

  if (result.canceled || !result.filePaths[0]) {
    return false;
  }

  const raw = await fs.readFile(result.filePaths[0]);
  const decrypted = decryptBackupPayload(raw, passphrase?.trim() || undefined);
  const payload = JSON.parse(gunzipSync(decrypted).toString("utf-8")) as BackupPayload;

  await fs.mkdir(getPapersDir(), { recursive: true });
  await fs.mkdir(getNotesRoot(), { recursive: true });
  await fs.rm(getPapersDir(), { recursive: true, force: true });
  await fs.rm(getNotesRoot(), { recursive: true, force: true });
  await fs.mkdir(getPapersDir(), { recursive: true });
  await fs.mkdir(getNotesRoot(), { recursive: true });

  const pdfByPaperId = new Map(payload.pdfs.map((item) => [item.paperId, item.contentBase64]));
  const restoredStore: StoreShape = {
    ...payload.store,
    papers: payload.store.papers.map((paper) => {
      const contentBase64 = pdfByPaperId.get(paper.id);
      const localPath = contentBase64 ? path.join(getPapersDir(), `${paper.id}.pdf`) : "";
      return {
        ...paper,
        localPath,
        sourcePath: paper.sourcePath ?? "",
        sourceType: contentBase64 ? (paper.sourceType ?? "pdf") : (paper.sourceType ?? "metadata")
      };
    })
  };

  for (const paper of restoredStore.papers) {
    const contentBase64 = pdfByPaperId.get(paper.id);
    if (!contentBase64 || !paper.localPath) {
      continue;
    }
    await fs.writeFile(paper.localPath, Buffer.from(contentBase64, "base64"));
  }

  for (const note of payload.notes) {
    const targetPath = resolveSafeNotePath(note.folder, note.fileName);
    await fs.mkdir(path.dirname(targetPath), { recursive: true });
    await fs.writeFile(targetPath, note.content, "utf-8");
  }

  await writeStore(restoredStore);
  await syncWatchFolders();
  return true;
}

function normalizeImportIdentifier(input: string): {
  kind: "doi" | "arxiv" | "pubmed" | "pmc" | "biorxiv" | "medrxiv" | "pdf-url" | "url";
  value: string;
} {
  const trimmed = input.trim();

  // Check for PubMed ID (PMID)
  const pmidMatch = trimmed.match(/(?:pubmed\.ncbi\.nlm\.nih\.gov\/|PMID:?\s*)(\d+)/i)
    ?? trimmed.match(/^(\d{7,8})$/);
  if (pmidMatch) {
    return {
      kind: "pubmed",
      value: pmidMatch[1]
    };
  }

  // Check for PMC ID
  // "PMC123", "PMC: 123", or any PMC article URL (old www.ncbi.nlm.nih.gov/pmc/… or pmc.ncbi.nlm.nih.gov/…).
  const pmcMatch = trimmed.match(/\bPMC:?\s*(\d+)/i);
  if (pmcMatch) {
    return {
      kind: "pmc",
      value: `PMC${pmcMatch[1]}`
    };
  }

  // Check for bioRxiv
  const biorxivMatch = trimmed.match(/biorxiv\.org\/content\/(?:early\/)?(?:\d{4}\/\d{2}\/\d{2}\/)?(10\.\d{4,9}\/[-._;()/:A-Z0-9]+)/i);
  if (biorxivMatch) {
    return {
      kind: "biorxiv",
      value: biorxivMatch[1]
    };
  }

  // Check for medRxiv
  const medrxivMatch = trimmed.match(/medrxiv\.org\/content\/(?:early\/)?(?:\d{4}\/\d{2}\/\d{2}\/)?(10\.\d{4,9}\/[-._;()/:A-Z0-9]+)/i);
  if (medrxivMatch) {
    return {
      kind: "medrxiv",
      value: medrxivMatch[1]
    };
  }

  const arxivId = normalizeArxivId(trimmed);
  if (arxivId) {
    return {
      kind: "arxiv",
      value: arxivId
    };
  }

  const doiMatch =
    trimmed.match(/doi\.org\/(10\.\d{4,9}\/[-._;()/:A-Z0-9]+)/i)
    ?? trimmed.match(/^(?:doi:\s*)?(10\.\d{4,9}\/[-._;()/:A-Z0-9]+)$/i);
  const arxivDoi = doiMatch?.[1].match(/^10\.48550\/arxiv\.(.+)$/i)?.[1];
  if (arxivDoi && normalizeArxivId(arxivDoi)) {
    return { kind: "arxiv", value: normalizeArxivId(arxivDoi)! };
  }
  if (doiMatch) {
    return {
      kind: "doi",
      value: normalizeDoi(doiMatch[1]) ?? doiMatch[1]
    };
  }

  if (/^https?:\/\/.+\.pdf(?:\?.*)?$/i.test(trimmed)) {
    return {
      kind: "pdf-url",
      value: trimmed
    };
  }

  if (/^https?:\/\//i.test(trimmed)) {
    return {
      kind: "url",
      value: trimmed
    };
  }

  throw new Error("Enter a DOI, arXiv ID, PubMed ID, PMC ID, bioRxiv/medRxiv URL, or PDF URL.");
}

function normalizeArxivId(input: string): string | undefined {
  let candidate = input.trim();
  const urlMatch =
    candidate.match(/(?:alpha)?arxiv\.org\/(?:abs|pdf|html|overview)\/([^?#]+)/i) ??
    candidate.match(/huggingface\.co\/papers\/([^?#/]+)/i);
  if (urlMatch?.[1]) {
    candidate = urlMatch[1];
  }

  candidate = candidate
    .replace(/^arxiv:\s*/i, "")
    .replace(/\/+$/, "")
    .replace(/\.pdf$/i, "")
    .trim();

  const match = candidate.match(/^((?:[a-z.-]+\/\d{7})|(?:\d{4}\.\d{4,5}))(?:v\d+)?$/i);
  return match?.[1];
}

function decodeXmlEntities(value: string): string {
  return value
    .replace(/<!\[CDATA\[([\s\S]*?)\]\]>/g, "$1")
    .replace(/&nbsp;/g, " ")
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/&quot;/g, "\"")
    .replace(/&#39;|&apos;/g, "'")
    .replace(/&amp;/g, "&");
}

function extractXmlElement(xml: string, tag: string): string | undefined {
  const escapedTag = tag.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  const match = xml.match(new RegExp(`<${escapedTag}\\b[^>]*>([\\s\\S]*?)<\\/${escapedTag}>`, "i"));
  return match?.[1];
}

function extractXmlLink(xml: string, predicate: (attrs: string) => boolean): string | undefined {
  for (const match of xml.matchAll(/<link\b([^>]*?)\/?>/gi)) {
    const attrs = match[1] ?? "";
    if (!predicate(attrs)) {
      continue;
    }

    const hrefMatch = attrs.match(/\bhref=(["'])(.*?)\1/i);
    if (hrefMatch?.[2]) {
      return decodeXmlEntities(hrefMatch[2]).trim();
    }
  }

  return undefined;
}

type ArxivMetadata = {
  title: string;
  authors: string[];
  abstract?: string;
  doi?: string;
  year?: number;
  link: string;
  externalPdfUrl: string;
  publisher?: string;
  catalogue?: string;
  issue?: string;
  pages?: string;
  series?: string;
  citationBibtex?: string;
  summary?: string;
};

type ArxivResolvedMetadata = {
  title?: string;
  authors?: string[];
  abstract?: string;
  year?: number;
  link?: string;
  externalPdfUrl?: string;
  arxivDoi?: string;
  relatedDoi?: string;
  journalReference?: string;
  subjects?: string;
  primaryClass?: string;
};

function htmlToPlainText(html: string): string {
  return decodeXmlEntities(
    html
      .replace(/<script\b[^>]*>[\s\S]*?<\/script>/gi, "\n")
      .replace(/<style\b[^>]*>[\s\S]*?<\/style>/gi, "\n")
      .replace(/<(br|hr)\b[^>]*\/?>/gi, "\n")
      .replace(/<\/(p|div|section|article|aside|header|footer|h1|h2|h3|h4|h5|h6|li|blockquote|dd|dt|tr|td|th|ul|ol)>/gi, "\n")
      .replace(/<[^>]+>/g, " ")
  )
    .replace(/\u00a0/g, " ")
    .replace(/\r/g, "")
    .replace(/[ \t]+\n/g, "\n")
    .replace(/\n[ \t]+/g, "\n")
    .replace(/[ \t]{2,}/g, " ")
    .replace(/\n{3,}/g, "\n\n")
    .trim();
}

function extractDelimitedBlock(text: string, label: string, nextLabels: string[]): string | undefined {
  const escapedLabel = label.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  const escapedNextLabels = nextLabels
    .map((entry) => entry.replace(/[.*+?^${}()|[\]\\]/g, "\\$&"))
    .join("|");
  const pattern = new RegExp(
    `(?:^|\\n)${escapedLabel}\\s*([\\s\\S]*?)(?=\\n(?:${escapedNextLabels})\\s*|$)`,
    "i"
  );
  const match = text.match(pattern);
  return match?.[1]?.trim();
}

function parseArxivAuthors(input: string | undefined): string[] {
  if (!input) {
    return [];
  }

  return input
    .replace(/\s+and\s+/gi, ", ")
    .split(/\s*,\s*/)
    .map((author) => sanitizeSingleLineField(author))
    .filter((author): author is string => Boolean(author))
    .slice(0, 20);
}

async function fetchArxivPageMetadata(arxivId: string): Promise<ArxivResolvedMetadata> {
  const response = await fetch(`https://arxiv.org/abs/${encodeURIComponent(arxivId)}`);
  if (!response.ok) {
    throw new Error(`Failed to fetch arXiv abstract page for ${arxivId}.`);
  }

  const html = await response.text();
  const text = htmlToPlainText(html);
  const pageHeader = text.split(/\n##\s+Submission history/i)[0] ?? text;
  const fallbackLink = `https://arxiv.org/abs/${arxivId}`;
  const fallbackPdfUrl = `https://arxiv.org/pdf/${arxivId}.pdf`;

  const title = sanitizeSingleLineField(
    extractDelimitedBlock(pageHeader, "Title:", ["Authors:", "Abstract:", "Comments:", "Subjects:", "Cite as:"])
  );
  const authors = parseArxivAuthors(
    extractDelimitedBlock(pageHeader, "Authors:", [
      "View a PDF",
      "Abstract:",
      "Comments:",
      "Subjects:",
      "Cite as:"
    ])
  );
  const abstract = sanitizeMultilineField(
    extractDelimitedBlock(pageHeader, "Abstract:", [
      "Comments:",
      "Subjects:",
      "Journal reference:",
      "Related DOI:",
      "Cite as:",
      "Submission history"
    ])
  );
  const subjects = sanitizeSingleLineField(
    extractDelimitedBlock(pageHeader, "Subjects:", ["Cite as:", "Journal reference:", "Related DOI:", "Submission history"])
  );
  const journalReference = sanitizeSingleLineField(
    extractDelimitedBlock(pageHeader, "Journal reference:", ["Related DOI:", "Submission history"])
  );
  const primaryClass = sanitizeSingleLineField(pageHeader.match(/Cite as:\s*[^\n[]+\[([^\]]+)\]/i)?.[1]);
  const relatedDoi = normalizeDoi(pageHeader.match(/Related DOI:\s*https?:\/\/doi\.org\/([^\s]+)/i)?.[1]);
  const arxivDoi = normalizeDoi(pageHeader.match(/https?:\/\/doi\.org\/(10\.48550\/arXiv\.[^\s]+)/i)?.[1]);
  const submittedYear = Number(pageHeader.match(/Submitted on .*?(\d{4})/i)?.[1] ?? "");
  const year = Number.isFinite(submittedYear) ? submittedYear : undefined;

  return {
    title,
    authors,
    abstract,
    year,
    link: fallbackLink,
    externalPdfUrl: fallbackPdfUrl,
    arxivDoi,
    relatedDoi,
    journalReference,
    subjects,
    primaryClass
  };
}

async function fetchArxivApiMetadata(arxivId: string): Promise<ArxivResolvedMetadata> {
  const response = await fetch(`https://export.arxiv.org/api/query?id_list=${encodeURIComponent(arxivId)}&max_results=1`);
  if (!response.ok) {
    throw new Error(`Failed to fetch arXiv metadata for ${arxivId}.`);
  }

  const xml = await response.text();
  const entry = xml.match(/<entry\b[\s\S]*?<\/entry>/i)?.[0];
  if (!entry) {
    throw new Error(`No arXiv record found for ${arxivId}.`);
  }

  const rawTitle = decodeXmlEntities(extractXmlElement(entry, "title") ?? "")
    .replace(/\s+/g, " ")
    .trim();
  const rawAuthors = [...entry.matchAll(/<author\b[^>]*>[\s\S]*?<name\b[^>]*>([\s\S]*?)<\/name>[\s\S]*?<\/author>/gi)]
    .map((match) => sanitizeSingleLineField(decodeXmlEntities(match[1])))
    .filter((value): value is string => Boolean(value))
    .slice(0, 20);
  const rawAbstract = decodeXmlEntities(extractXmlElement(entry, "summary") ?? "")
    .replace(/\s+/g, " ")
    .trim();
  const rawPublished = sanitizeSingleLineField(decodeXmlEntities(extractXmlElement(entry, "published") ?? ""));
  const publishedYear = rawPublished ? new Date(rawPublished).getUTCFullYear() : undefined;
  const relatedDoi = normalizeDoi(
    sanitizeSingleLineField(decodeXmlEntities(extractXmlElement(entry, "arxiv:doi") ?? ""))
  );
  const journalRef = sanitizeSingleLineField(
    decodeXmlEntities(extractXmlElement(entry, "arxiv:journal_ref") ?? "")
  );
  const fallbackLink = `https://arxiv.org/abs/${arxivId}`;
  const fallbackPdfUrl = `https://arxiv.org/pdf/${arxivId}.pdf`;
  const arxivLink = sanitizeSingleLineField(
    extractXmlLink(entry, (attrs) => /rel=["']alternate["']/i.test(attrs))
  ) ?? fallbackLink;
  const pdfLink = sanitizeSingleLineField(
    extractXmlLink(entry, (attrs) =>
      /title=["']pdf["']/i.test(attrs) || /type=["']application\/pdf["']/i.test(attrs)
    )
  ) ?? fallbackPdfUrl;
  const primaryClass = sanitizeSingleLineField(entry.match(/<arxiv:primary_category\b[^>]*term=(["'])(.*?)\1/i)?.[2]);
  const subjects = [...entry.matchAll(/<category\b[^>]*term=(["'])(.*?)\1/gi)]
    .map((match) => sanitizeSingleLineField(decodeXmlEntities(match[2])))
    .filter((value): value is string => Boolean(value))
    .join("; ");

  return {
    title: sanitizeSingleLineField(rawTitle),
    authors: rawAuthors,
    abstract: sanitizeMultilineField(rawAbstract),
    year: publishedYear && !Number.isNaN(publishedYear) ? publishedYear : undefined,
    link: arxivLink,
    externalPdfUrl: pdfLink,
    relatedDoi,
    journalReference: journalRef,
    subjects: sanitizeSingleLineField(subjects),
    primaryClass
  };
}

async function fetchArxivMetadata(arxivId: string): Promise<ArxivMetadata> {
  // The abstract page has everything we need; arXiv's API (which rate-limits hard) is only
  // asked when the page didn't give us a title.
  const page: ArxivResolvedMetadata = await fetchArxivPageMetadata(arxivId).catch(() => ({}));
  const api: ArxivResolvedMetadata = page.title ? {} : await fetchArxivApiMetadata(arxivId).catch(() => ({}));

  if (!page.title && !api.title) {
    throw new Error(`No arXiv record found for ${arxivId}.`);
  }

  const doiForEnrichment = page.relatedDoi ?? api.relatedDoi;
  const crossref = doiForEnrichment ? await enrichFromCrossref(doiForEnrichment) : {};
  const title = sanitizeSingleLineField(page.title ?? api.title) ?? `arXiv:${arxivId}`;
  const authors = (page.authors?.length ? page.authors : api.authors) ?? [];
  const abstract = sanitizeMultilineField(page.abstract ?? api.abstract);
  const link = sanitizeSingleLineField(page.link ?? api.link) ?? `https://arxiv.org/abs/${arxivId}`;
  const externalPdfUrl = sanitizeSingleLineField(page.externalPdfUrl ?? api.externalPdfUrl) ?? `https://arxiv.org/pdf/${arxivId}.pdf`;
  const year = crossref.year ?? page.year ?? api.year;
  const primaryClass = sanitizeSingleLineField(page.primaryClass ?? api.primaryClass);
  const journalReference = sanitizeSingleLineField(page.journalReference ?? api.journalReference);
  const subjects = sanitizeSingleLineField(page.subjects ?? api.subjects);
  const doi = normalizeDoi(crossref.doi ?? doiForEnrichment ?? page.arxivDoi ?? api.arxivDoi);
  const publisher = sanitizeSingleLineField(crossref.publisher ?? "arXiv");
  const catalogue = sanitizeSingleLineField(journalReference ?? crossref.catalogue ?? primaryClass ?? "arXiv");
  const series = sanitizeSingleLineField(subjects ?? primaryClass);
  const issue = sanitizeSingleLineField(crossref.issue);
  const pages = sanitizeSingleLineField(crossref.pages);
  const generatedBibtex = buildArxivBibtexCitation(arxivId, {
    title,
    authors,
    year,
    link,
    doi,
    primaryClass: primaryClass ?? undefined,
    journalReference: journalReference ?? undefined
  });
  const citationBibtex =
    sanitizeMultilineField(generatedBibtex)
    ?? sanitizeMultilineField(await fetchBibtexFromDoi(doi))
    ?? sanitizeMultilineField(buildBibtexCitation({
      title,
      authors,
      year,
      link,
      doi,
      publisher,
      catalogue,
      issue,
      pages,
      series
    }));

  return {
    title,
    authors,
    abstract,
    doi,
    year,
    link,
    externalPdfUrl,
    publisher,
    catalogue,
    issue,
    pages,
    series,
    citationBibtex,
    summary: abstract ?? ""
  };
}

type PubMedMetadata = {
  title: string;
  authors: string[];
  abstract?: string;
  doi?: string;
  pmid: string;
  pmcid?: string;
  year?: number;
  link: string;
  externalPdfUrl?: string;
  publisher?: string;
  catalogue?: string;
  issue?: string;
  pages?: string;
  volume?: string;
  citationBibtex?: string;
  summary?: string;
};

async function fetchPubMedMetadata(pmid: string): Promise<PubMedMetadata> {
  // Fetch metadata from PubMed E-utilities API
  const esummaryUrl = `https://eutils.ncbi.nlm.nih.gov/entrez/eutils/esummary.fcgi?db=pubmed&id=${pmid}&retmode=json`;
  const efetchUrl = `https://eutils.ncbi.nlm.nih.gov/entrez/eutils/efetch.fcgi?db=pubmed&id=${pmid}&retmode=xml`;

  const [summaryResponse, fetchResponse] = await Promise.all([
    fetch(esummaryUrl),
    fetch(efetchUrl)
  ]);

  if (!summaryResponse.ok || !fetchResponse.ok) {
    throw new Error(`Failed to fetch PubMed metadata for PMID: ${pmid}`);
  }

  const summaryData = await summaryResponse.json() as {
    result?: {
      [key: string]: {
        title?: string;
        authors?: Array<{ name?: string }>;
        pubdate?: string;
        fulljournalname?: string;
        volume?: string;
        issue?: string;
        pages?: string;
        articleids?: Array<{ idtype?: string; value?: string }>;
      };
    };
  };

  const xmlText = await fetchResponse.text();

  const article = summaryData.result?.[pmid];
  if (!article) {
    throw new Error(`No PubMed record found for PMID: ${pmid}`);
  }

  // Extract title
  // PubMed titles end with a period ("… Diffusion MRI."); drop it, but keep "?" or "…".
  const title = sanitizeSingleLineField(cleanMarkup(article.title).replace(/(?<!\.)\.$/, "")) ?? `PMID: ${pmid}`;

  // Extract authors
  const authors = (article.authors?.map(a => a.name).filter(Boolean) as string[]) ?? [];

  // Extract abstract from XML
  let abstract: string | undefined;
  const abstractMatch = xmlText.match(/<Abstract>([\s\S]*?)<\/Abstract>/i);
  if (abstractMatch) {
    // Structured abstracts (Background/Methods/…) become separate paragraphs.
    const abstractText = abstractMatch[1]
      .replace(/<AbstractText[^>]*Label="([^"]+)"[^>]*>([\s\S]*?)<\/AbstractText>/gi, "<p>$1: $2</p>")
      .replace(/<AbstractText[^>]*>([\s\S]*?)<\/AbstractText>/gi, "<p>$1</p>")
      .trim();
    abstract = sanitizeMultilineField(cleanMarkup(abstractText, { keepParagraphs: true }));
  }

  // Extract DOI and PMC ID
  let doi: string | undefined;
  let pmcid: string | undefined;

  if (article.articleids) {
    for (const id of article.articleids) {
      if (id.idtype === "doi") {
        doi = normalizeDoi(id.value);
      } else if (id.idtype === "pmc") {
        pmcid = id.value;
      }
    }
  }

  // Extract year
  let year: number | undefined;
  if (article.pubdate) {
    const yearMatch = article.pubdate.match(/\d{4}/);
    if (yearMatch) {
      year = parseInt(yearMatch[0], 10);
    }
  }

  const link = `https://pubmed.ncbi.nlm.nih.gov/${pmid}/`;

  // Try to get PDF from PMC if available
  let externalPdfUrl: string | undefined;
  if (pmcid) {
    externalPdfUrl = `https://pmc.ncbi.nlm.nih.gov/articles/${pmcid}/pdf/`;
  }

  const publisher = sanitizeSingleLineField(article.fulljournalname);
  const catalogue = publisher;
  const volume = sanitizeSingleLineField(article.volume);
  const issue = sanitizeSingleLineField(article.issue);
  const pages = sanitizeSingleLineField(article.pages);

  // Build BibTeX citation
  const citationBibtex = buildBibtexCitation({
    title,
    authors,
    year,
    link,
    doi,
    publisher,
    catalogue,
    issue,
    pages,
    series: volume
  });

  return {
    title,
    authors,
    abstract,
    doi,
    pmid,
    pmcid,
    year,
    link,
    externalPdfUrl,
    publisher,
    catalogue,
    issue,
    pages,
    volume,
    citationBibtex: sanitizeMultilineField(citationBibtex),
    summary: abstract ?? ""
  };
}

async function fetchPMCMetadata(pmcid: string): Promise<PubMedMetadata> {
  // Convert PMC ID to PMID first, then fetch metadata
  const convertUrl = `https://pmc.ncbi.nlm.nih.gov/tools/idconv/api/v1/articles/?ids=${encodeURIComponent(pmcid)}&format=json&tool=researchhub`;
  const convertResponse = await fetch(convertUrl);

  if (!convertResponse.ok) {
    throw new Error(`Failed to convert PMC ID: ${pmcid}`);
  }

  const convertData = await convertResponse.json() as {
    records?: Array<{ pmid?: string | number }>;
  };

  const rawPmid = convertData.records?.[0]?.pmid;
  const pmid = rawPmid !== undefined && rawPmid !== null ? String(rawPmid) : undefined;
  if (!pmid) {
    throw new Error(`Could not find PMID for PMC ID: ${pmcid}`);
  }

  return fetchPubMedMetadata(pmid);
}

async function fetchBioRxivMetadata(doi: string): Promise<ArxivMetadata> {
  const url = `https://api.biorxiv.org/details/biorxiv/${doi}`;
  const response = await fetch(url);

  if (!response.ok) {
    throw new Error(`Failed to fetch bioRxiv metadata for DOI: ${doi}`);
  }

  const data = await response.json() as {
    collection?: Array<{
      title?: string;
      authors?: string;
      abstract?: string;
      doi?: string;
      date?: string;
      category?: string;
    }>;
  };

  const paper = data.collection?.[0];
  if (!paper) {
    throw new Error(`No bioRxiv record found for DOI: ${doi}`);
  }

  const title = sanitizeSingleLineField(cleanMarkup(paper.title)) ?? `bioRxiv: ${doi}`;
  const authors = paper.authors?.split(";").map(a => a.trim()).filter(Boolean) ?? [];
  const abstract = sanitizeMultilineField(paper.abstract);
  const link = `https://www.biorxiv.org/content/${doi}`;
  const externalPdfUrl = `https://www.biorxiv.org/content/${doi}.full.pdf`;

  let year: number | undefined;
  if (paper.date) {
    const yearMatch = paper.date.match(/\d{4}/);
    if (yearMatch) {
      year = parseInt(yearMatch[0], 10);
    }
  }

  return {
    title,
    authors,
    abstract,
    doi,
    year,
    link,
    externalPdfUrl,
    publisher: "bioRxiv",
    catalogue: paper.category ?? "bioRxiv",
    citationBibtex: buildBibtexCitation({
      title,
      authors,
      year,
      link,
      doi,
      publisher: "bioRxiv",
      catalogue: paper.category ?? "bioRxiv"
    }),
    summary: abstract ?? ""
  };
}

async function fetchMedRxivMetadata(doi: string): Promise<ArxivMetadata> {
  const url = `https://api.biorxiv.org/details/medrxiv/${doi}`;
  const response = await fetch(url);

  if (!response.ok) {
    throw new Error(`Failed to fetch medRxiv metadata for DOI: ${doi}`);
  }

  const data = await response.json() as {
    collection?: Array<{
      title?: string;
      authors?: string;
      abstract?: string;
      doi?: string;
      date?: string;
      category?: string;
    }>;
  };

  const paper = data.collection?.[0];
  if (!paper) {
    throw new Error(`No medRxiv record found for DOI: ${doi}`);
  }

  const title = sanitizeSingleLineField(cleanMarkup(paper.title)) ?? `medRxiv: ${doi}`;
  const authors = paper.authors?.split(";").map(a => a.trim()).filter(Boolean) ?? [];
  const abstract = sanitizeMultilineField(paper.abstract);
  const link = `https://www.medrxiv.org/content/${doi}`;
  const externalPdfUrl = `https://www.medrxiv.org/content/${doi}.full.pdf`;

  let year: number | undefined;
  if (paper.date) {
    const yearMatch = paper.date.match(/\d{4}/);
    if (yearMatch) {
      year = parseInt(yearMatch[0], 10);
    }
  }

  return {
    title,
    authors,
    abstract,
    doi,
    year,
    link,
    externalPdfUrl,
    publisher: "medRxiv",
    catalogue: paper.category ?? "medRxiv",
    citationBibtex: buildBibtexCitation({
      title,
      authors,
      year,
      link,
      doi,
      publisher: "medRxiv",
      catalogue: paper.category ?? "medRxiv"
    }),
    summary: abstract ?? ""
  };
}

const DOWNLOAD_USER_AGENT = "ResearchHub/1.0 (Academic Research Paper Manager)";

class PermanentDownloadError extends Error {}

async function downloadPdfToTemp(url: string, maxRetries = 3): Promise<string> {
  let lastError: Error | null = null;

  for (let attempt = 1; attempt <= maxRetries; attempt++) {
    const controller = new AbortController();
    const timeoutId = setTimeout(() => controller.abort(), 60000); // 60 second timeout
    try {
      const response = await fetch(url, {
        signal: controller.signal,
        headers: { "User-Agent": DOWNLOAD_USER_AGENT, Accept: "application/pdf,*/*;q=0.8" }
      });

      if (!response.ok) {
        // 4xx (other than rate limiting) won't change on retry: publisher blocks, missing files.
        const message = `HTTP ${response.status}${response.statusText ? `: ${response.statusText}` : ""}`;
        if (response.status >= 400 && response.status < 500 && response.status !== 429) {
          throw new PermanentDownloadError(message);
        }
        throw new Error(message);
      }

      const bytes = Buffer.from(await response.arrayBuffer());

      // Verify it's actually a PDF (sites often answer with an HTML login or bot-check page).
      if (bytes.length < 4 || bytes.toString("utf8", 0, 4) !== "%PDF") {
        throw new PermanentDownloadError("the link returned a web page, not a PDF");
      }

      const tempPath = path.join(app.getPath("temp"), `researchhub-import-${randomUUID()}.pdf`);
      await fs.writeFile(tempPath, bytes);
      return tempPath;
    } catch (error) {
      lastError = error as Error;
      console.warn(`Download attempt ${attempt}/${maxRetries} failed for ${url}:`, (error as Error).message);
      if (error instanceof PermanentDownloadError) break;

      if (attempt < maxRetries) {
        // Exponential backoff: wait 2^attempt seconds
        const delayMs = Math.min(1000 * Math.pow(2, attempt), 10000);
        await new Promise((resolve) => setTimeout(resolve, delayMs));
      }
    } finally {
      clearTimeout(timeoutId);
    }
  }

  throw new Error(`Couldn't download the PDF (${lastError?.message || "unknown error"})`);
}

/* ── Finding an open-access PDF for a DOI / PubMed record ─────────────
 * Publishers such as Wiley and bioRxiv refuse automated downloads, even for open-access
 * papers. The same papers are usually also available from sources that welcome programs:
 * PubMed Central's open-data bucket (an official NCBI service), repositories that OpenAlex
 * knows about, and arXiv. We try those first, then the publisher's own links. */

type OpenAccessLookup = {
  urls: string[];
  pmcid?: string;
  pmid?: string;
  title?: string;
  authors?: string[];
  year?: number;
  venue?: string;
  landingPage?: string;
};

async function fetchJsonQuietly<T>(url: string, timeoutMs = 15000): Promise<T | null> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    const response = await fetch(url, { signal: controller.signal, headers: { "User-Agent": DOWNLOAD_USER_AGENT, Accept: "application/json" } });
    return response.ok ? ((await response.json()) as T) : null;
  } catch {
    return null;
  } finally {
    clearTimeout(timer);
  }
}

function normalizePmcid(value?: string | null): string | undefined {
  const digits = value?.match(/(\d{4,})\/?$/)?.[1] ?? value?.match(/PMC(\d+)/i)?.[1];
  return digits ? `PMC${digits}` : undefined;
}

/** The PDF in NCBI's PMC open-access bucket (latest version), if the article is in it. */
async function pmcOpenDataPdf(pmcid: string): Promise<string | undefined> {
  const id = normalizePmcid(pmcid);
  if (!id) return undefined;
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 15000);
  try {
    const response = await fetch(
      `https://pmc-oa-opendata.s3.amazonaws.com/?list-type=2&prefix=${encodeURIComponent(`${id}.`)}&max-keys=500`,
      { signal: controller.signal, headers: { "User-Agent": DOWNLOAD_USER_AGENT } }
    );
    if (!response.ok) return undefined;
    const xml = await response.text();
    const pdfs = [...xml.matchAll(/<Key>([^<]+)<\/Key>/g)]
      .map((match) => match[1])
      .map((key) => ({ key, version: Number(key.match(/^PMC\d+\.(\d+)\/PMC\d+\.\1\.pdf$/)?.[1] ?? Number.NaN) }))
      .filter((entry) => Number.isFinite(entry.version))
      .sort((a, b) => b.version - a.version);
    return pdfs[0] ? `https://pmc-oa-opendata.s3.amazonaws.com/${pdfs[0].key}` : undefined;
  } catch {
    return undefined;
  } finally {
    clearTimeout(timer);
  }
}

function arxivIdFromLocation(url?: string | null): string | undefined {
  return url?.match(/arxiv\.org\/(?:abs|pdf)\/([^?#]+?)(?:v\d+)?(?:\.pdf)?$/i)?.[1];
}

async function findOpenAccessPdfs(ids: { doi?: string; pmcid?: string; pmid?: string }): Promise<OpenAccessLookup> {
  type Location = { landing_page_url?: string | null; pdf_url?: string | null };
  type Work = {
    title?: string;
    publication_year?: number;
    ids?: { pmid?: string; pmcid?: string };
    authorships?: Array<{ author?: { display_name?: string } }>;
    primary_location?: (Location & { source?: { display_name?: string } | null }) | null;
    best_oa_location?: Location | null;
    locations?: Location[];
  };
  const lookup = ids.doi
    ? `doi:${ids.doi}`
    : ids.pmid
      ? `pmid:${ids.pmid}`
      : ids.pmcid
        ? `pmcid:${normalizePmcid(ids.pmcid)}`
        : "";
  const select = "title,publication_year,ids,authorships,primary_location,best_oa_location,locations";
  const work = lookup
    ? await fetchJsonQuietly<Work>(`https://api.openalex.org/works/${encodeURIComponent(lookup)}?select=${select}`)
    : null;

  const pmcid = normalizePmcid(ids.pmcid) ?? normalizePmcid(work?.ids?.pmcid);
  const pmid = ids.pmid ?? work?.ids?.pmid?.match(/(\d+)\/?$/)?.[1];
  const urls: string[] = [];
  const add = (url?: string | null) => {
    if (url && /^https?:\/\//i.test(url) && !urls.includes(url)) urls.push(url);
  };

  if (pmcid) add(await pmcOpenDataPdf(pmcid));
  add(work?.best_oa_location?.pdf_url);
  add(work?.primary_location?.pdf_url);
  for (const location of work?.locations ?? []) add(location.pdf_url);
  for (const location of work?.locations ?? []) {
    const arxivId = arxivIdFromLocation(location.landing_page_url ?? location.pdf_url);
    if (arxivId) add(`https://arxiv.org/pdf/${arxivId}`);
  }

  if (ids.doi) {
    const crossref = await fetchJsonQuietly<{ message?: { link?: Array<{ URL?: string; "content-type"?: string }> } }>(
      `https://api.crossref.org/works/${encodeURIComponent(ids.doi)}`
    );
    for (const link of crossref?.message?.link ?? []) {
      const type = (link["content-type"] ?? "").toLowerCase();
      if (type.includes("pdf") || (type === "unspecified" && /pdf/i.test(link.URL ?? ""))) add(link.URL);
    }
  }

  return {
    urls,
    pmcid,
    pmid,
    title: work?.title ? cleanMarkup(work.title) : undefined,
    authors: (work?.authorships ?? []).map((entry) => entry.author?.display_name ?? "").filter(Boolean).slice(0, 12),
    year: work?.publication_year,
    venue: work?.primary_location?.source?.display_name ?? undefined,
    landingPage: ids.doi ? `https://doi.org/${ids.doi}` : undefined
  };
}

/** Last resort: the publisher page's <meta name="citation_pdf_url">, which many journals provide. */
async function pdfFromLandingPage(pageUrl?: string): Promise<string | undefined> {
  if (!pageUrl) return undefined;
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 20000);
  try {
    const response = await fetch(pageUrl, {
      signal: controller.signal,
      headers: { "User-Agent": DOWNLOAD_USER_AGENT, Accept: "text/html,application/xhtml+xml" }
    });
    if (!response.ok || !(response.headers.get("content-type") ?? "").includes("html")) return undefined;
    const html = (await response.text()).slice(0, 400000);
    const meta =
      html.match(/<meta[^>]+name=["']citation_pdf_url["'][^>]*content=["']([^"']+)["']/i)?.[1] ??
      html.match(/<meta[^>]+content=["']([^"']+)["'][^>]*name=["']citation_pdf_url["']/i)?.[1];
    return meta ? new URL(meta.replace(/&amp;/g, "&"), response.url).toString() : undefined;
  } catch {
    return undefined;
  } finally {
    clearTimeout(timer);
  }
}

/** Try each candidate once; returns the first that yields a real PDF. */
async function downloadFirstPdf(
  urls: string[],
  lastResort?: () => Promise<string | undefined>
): Promise<{ path: string; url: string } | null> {
  const tried = new Set<string>();
  for (const url of urls) {
    tried.add(url);
    try {
      return { path: await downloadPdfToTemp(url, 2), url };
    } catch {
      // Try the next source.
    }
  }
  const extra = lastResort ? await lastResort() : undefined;
  if (extra && !tried.has(extra)) {
    try {
      return { path: await downloadPdfToTemp(extra, 2), url: extra };
    } catch {
      return null;
    }
  }
  return null;
}

async function createMetadataOnlyPaper(metadata: Partial<PaperRecord> & Pick<PaperRecord, "title">): Promise<PaperRecord> {
  const state = await readStore();
  const existing = metadata.doi
    ? state.papers.find((paper) => paper.doi?.toLowerCase() === metadata.doi?.toLowerCase())
    : undefined;

  if (existing) {
    return withPdfUrl(existing);
  }

  const paper: PaperRecord = {
    id: randomUUID(),
    sourcePath: "",
    localPath: "",
    sourceType: "metadata",
    externalUrl: metadata.externalUrl ?? metadata.link,
    externalPdfUrl: metadata.externalPdfUrl,
    title: cleanTitle(metadata.title) || metadata.title,
    authors: metadata.authors ?? [],
    link: metadata.link,
    doi: metadata.doi,
    isbn: metadata.isbn,
    year: metadata.year,
    abstract: cleanAbstract(metadata.abstract),
    publisher: metadata.publisher,
    catalogue: metadata.catalogue,
    issue: metadata.issue,
    pages: metadata.pages,
    series: metadata.series,
    citationBibtex: metadata.citationBibtex,
    summary: cleanAbstract(metadata.summary ?? metadata.abstract) ?? "",
    rawText: metadata.rawText ?? "",
    referenceEstimate: metadata.referenceEstimate ?? 0,
    importedAt: new Date().toISOString(),
    categoryId: UNCATEGORIZED_ID,
    views: 0,
    timeSpentSeconds: 0,
    readingProgress: 0
  };

  state.papers.unshift(paper);
  await writeStore(state);
  return withPdfUrl(paper);
}

/** A paper already in the library that this identifier points at, if any. */
async function findExistingPaper(target: ReturnType<typeof normalizeImportIdentifier>): Promise<PaperRecord | undefined> {
  const state = await readStore();
  const value = target.value.toLowerCase();
  return state.papers.find((paper) => {
    const links = [paper.link, paper.externalUrl, paper.externalPdfUrl].filter(Boolean).map((link) => link!.toLowerCase());
    switch (target.kind) {
      case "doi":
      case "biorxiv":
      case "medrxiv":
        return paper.doi?.toLowerCase() === value;
      case "arxiv":
        return (
          paper.doi?.toLowerCase() === `10.48550/arxiv.${value}` ||
          links.some((link) => normalizeArxivId(link)?.toLowerCase() === value)
        );
      case "pubmed":
        return links.some((link) => link.match(/pubmed\.ncbi\.nlm\.nih\.gov\/(\d+)/)?.[1] === value);
      case "pmc":
        return links.some((link) => link.match(/\bpmc(\d+)/)?.[1] === value.replace(/^pmc/, ""));
      default:
        return false;
    }
  });
}

async function importIdentifier(input: string) {
  const target = normalizeImportIdentifier(input);

  // Already in the library: reuse it, and fetch the PDF if it was saved without one.
  const existing = await findExistingPaper(target);
  if (existing) {
    if (existing.localPath && (await pathExists(existing.localPath))) return withPdfUrl(existing);
    return findPdfForPaper(existing.id).catch(() => withPdfUrl(existing));
  }

  if (target.kind === "pdf-url") {
    const downloadedPath = await downloadPdfToTemp(target.value);
    const imported = await importPdf(downloadedPath);
    const updated = await updatePaper(imported.id, {
      link: target.value,
      summary: imported.summary
    });
    return updated;
  }

  if (target.kind === "arxiv") {
    const fallbackLink = `https://arxiv.org/abs/${target.value}`;
    const metadata = await fetchArxivMetadata(target.value).catch((error) => {
      console.warn(`Failed to fetch arXiv metadata for ${target.value}:`, error);
      return null;
    });
    const pdfUrl = metadata?.externalPdfUrl ?? `https://arxiv.org/pdf/${target.value}.pdf`;

    try {
      const downloadedPath = await downloadPdfToTemp(pdfUrl);
      const imported = await importPdf(downloadedPath);

      return updatePaper(imported.id, {
        title: metadata?.title ?? imported.title,
        authors: metadata?.authors?.length ? metadata.authors : imported.authors,
        link: metadata?.link ?? fallbackLink,
        externalUrl: metadata?.link ?? fallbackLink,
        externalPdfUrl: pdfUrl,
        sourceType: "arxiv",
        ...(metadata?.doi ? { doi: metadata.doi } : {}),
        ...(typeof metadata?.year === "number" ? { year: metadata.year } : {}),
        ...(metadata?.abstract ? { abstract: metadata.abstract } : {}),
        ...(metadata?.publisher ? { publisher: metadata.publisher } : {}),
        ...(metadata?.catalogue ? { catalogue: metadata.catalogue } : {}),
        ...(metadata?.issue ? { issue: metadata.issue } : {}),
        ...(metadata?.pages ? { pages: metadata.pages } : {}),
        ...(metadata?.series ? { series: metadata.series } : {}),
        ...(metadata?.citationBibtex ? { citationBibtex: metadata.citationBibtex } : {}),
        ...(metadata?.summary ? { summary: metadata.summary } : imported.summary ? { summary: imported.summary } : {})
      });
    } catch (error) {
      if (metadata) {
        return createMetadataOnlyPaper({
          sourceType: "arxiv",
          externalUrl: metadata.link,
          externalPdfUrl: pdfUrl,
          title: metadata.title,
          authors: metadata.authors,
          link: metadata.link,
          doi: metadata.doi,
          year: metadata.year,
          abstract: metadata.abstract,
          publisher: metadata.publisher,
          catalogue: metadata.catalogue,
          issue: metadata.issue,
          pages: metadata.pages,
          series: metadata.series,
          citationBibtex: metadata.citationBibtex,
          summary: metadata.summary
        });
      }

      throw error;
    }
  }

  if (target.kind === "pubmed" || target.kind === "pmc") {
    const metadata = target.kind === "pubmed" ? await fetchPubMedMetadata(target.value) : await fetchPMCMetadata(target.value);
    // The same paper may already be in the library under its DOI.
    const sameDoi = metadata.doi ? await findExistingPaper({ kind: "doi", value: metadata.doi }) : undefined;
    if (sameDoi) {
      if (sameDoi.localPath && (await pathExists(sameDoi.localPath))) return withPdfUrl(sameDoi);
      return findPdfForPaper(sameDoi.id).catch(() => withPdfUrl(sameDoi));
    }
    const lookup = await findOpenAccessPdfs({ doi: metadata.doi, pmcid: metadata.pmcid, pmid: metadata.pmid });
    const found = await downloadFirstPdf(lookup.urls, () => pdfFromLandingPage(lookup.landingPage));
    const details = {
      title: metadata.title,
      authors: metadata.authors,
      link: metadata.link,
      externalUrl: metadata.link,
      doi: metadata.doi,
      year: metadata.year,
      abstract: metadata.abstract,
      publisher: metadata.publisher,
      catalogue: metadata.catalogue,
      issue: metadata.issue,
      pages: metadata.pages,
      series: metadata.volume,
      citationBibtex: metadata.citationBibtex,
      summary: metadata.summary
    };

    if (found) {
      const imported = await importPdf(found.path);
      return updatePaper(imported.id, { ...details, externalPdfUrl: found.url, sourceType: "metadata" });
    }

    return createMetadataOnlyPaper({
      ...details,
      sourceType: "metadata",
      externalPdfUrl: lookup.urls[0] ?? metadata.externalPdfUrl
    });
  }

  if (target.kind === "biorxiv") {
    const metadata = await fetchBioRxivMetadata(target.value);

    try {
      // bioRxiv blocks automated downloads; PubMed Central or a repository often has a copy.
      const lookup = await findOpenAccessPdfs({ doi: metadata.doi ?? target.value });
      const found = await downloadFirstPdf([...lookup.urls, metadata.externalPdfUrl]);
      if (!found) throw new Error("No downloadable PDF found");
      const imported = await importPdf(found.path);

      return updatePaper(imported.id, {
        title: metadata.title,
        authors: metadata.authors,
        link: metadata.link,
        externalUrl: metadata.link,
        externalPdfUrl: metadata.externalPdfUrl,
        sourceType: "metadata",
        doi: metadata.doi,
        year: metadata.year,
        abstract: metadata.abstract,
        publisher: metadata.publisher,
        catalogue: metadata.catalogue,
        citationBibtex: metadata.citationBibtex,
        summary: metadata.summary
      });
    } catch (error) {
      console.warn(`Failed to download bioRxiv PDF:`, error);
      return createMetadataOnlyPaper({
        sourceType: "metadata",
        title: metadata.title,
        authors: metadata.authors,
        link: metadata.link,
        externalUrl: metadata.link,
        externalPdfUrl: metadata.externalPdfUrl,
        doi: metadata.doi,
        year: metadata.year,
        abstract: metadata.abstract,
        publisher: metadata.publisher,
        catalogue: metadata.catalogue,
        citationBibtex: metadata.citationBibtex,
        summary: metadata.summary
      });
    }
  }

  if (target.kind === "medrxiv") {
    const metadata = await fetchMedRxivMetadata(target.value);

    try {
      // medRxiv blocks automated downloads; PubMed Central or a repository often has a copy.
      const lookup = await findOpenAccessPdfs({ doi: metadata.doi ?? target.value });
      const found = await downloadFirstPdf([...lookup.urls, metadata.externalPdfUrl]);
      if (!found) throw new Error("No downloadable PDF found");
      const imported = await importPdf(found.path);

      return updatePaper(imported.id, {
        title: metadata.title,
        authors: metadata.authors,
        link: metadata.link,
        externalUrl: metadata.link,
        externalPdfUrl: metadata.externalPdfUrl,
        sourceType: "metadata",
        doi: metadata.doi,
        year: metadata.year,
        abstract: metadata.abstract,
        publisher: metadata.publisher,
        catalogue: metadata.catalogue,
        citationBibtex: metadata.citationBibtex,
        summary: metadata.summary
      });
    } catch (error) {
      console.warn(`Failed to download medRxiv PDF:`, error);
      return createMetadataOnlyPaper({
        sourceType: "metadata",
        title: metadata.title,
        authors: metadata.authors,
        link: metadata.link,
        externalUrl: metadata.link,
        externalPdfUrl: metadata.externalPdfUrl,
        doi: metadata.doi,
        year: metadata.year,
        abstract: metadata.abstract,
        publisher: metadata.publisher,
        catalogue: metadata.catalogue,
        citationBibtex: metadata.citationBibtex,
        summary: metadata.summary
      });
    }
  }

  if (target.kind === "doi") {
    const doi = target.value;
    const [metadata, lookup] = await Promise.all([enrichFromCrossref(doi), findOpenAccessPdfs({ doi })]);
    const link = metadata.link ?? `https://doi.org/${doi}`;
    const found = await downloadFirstPdf(lookup.urls, () => pdfFromLandingPage(lookup.landingPage));
    const citationBibtex = await fetchBibtexFromDoi(doi).catch(() => undefined);
    const details = {
      title: metadata.title ?? lookup.title,
      authors: metadata.authors?.length ? metadata.authors : lookup.authors,
      link,
      externalUrl: link,
      doi: metadata.doi ?? doi,
      year: metadata.year ?? lookup.year,
      abstract: metadata.abstract,
      publisher: metadata.publisher,
      catalogue: metadata.catalogue ?? lookup.venue,
      issue: metadata.issue,
      pages: metadata.pages,
      series: metadata.series,
      citationBibtex,
      summary: metadata.abstract
    };

    if (found) {
      const imported = await importPdf(found.path);
      return updatePaper(imported.id, {
        ...details,
        title: details.title ?? imported.title,
        authors: details.authors?.length ? details.authors : imported.authors,
        summary: details.summary ?? imported.summary,
        externalPdfUrl: found.url
      });
    }

    return createMetadataOnlyPaper({
      ...details,
      sourceType: "doi",
      title: details.title ?? doi,
      authors: details.authors ?? [],
      externalPdfUrl: lookup.urls[0]
    });
  }

  throw new Error("Unsupported identifier type.");
}

type AskAIOptions = {
  provider?: AIProvider;
  model?: string;
  apiKey?: string;
};

function resolveAIOptions(options?: AskAIOptions) {
  const provider: AIProvider = isAIProvider(options?.provider) ? options.provider : "anthropic";
  const model = options?.model?.trim() || DEFAULT_AI_MODELS[provider];
  const apiKey = options?.apiKey?.trim() ?? "";
  return { provider, model, apiKey };
}

function withNote(result: { usedModel: string; answer: string; note?: string }): { usedModel: string; answer: string } {
  return { usedModel: result.usedModel, answer: result.note ? `${result.answer}\n\n_${result.note}_` : result.answer };
}

function buildAIPrompt(paper: PaperRecord, contextSnippet: string, question: string): {
  system: string;
  user: string;
} {
  return {
    system:
      "You are a research assistant. Answer from provided paper context first. If uncertain, say what is missing.",
    user: `Paper title: ${paper.title}\n\nContext:\n${contextSnippet}\n\nQuestion: ${question}`
  };
}

function buildMultiPaperAIPrompt(papers: PaperRecord[], question: string): {
  system: string;
  user: string;
  contextSnippet: string;
} {
  const contextSnippet = papers
    .map((paper, index) => {
      const paperContext = (paper.rawText ?? paper.abstract ?? paper.summary ?? "").slice(0, 2800);
      return `Paper ${index + 1}: ${paper.title}\nAuthors: ${paper.authors.join(", ") || "Unknown authors"}\nYear: ${paper.year ?? "N/A"}\n\n${paperContext}`;
    })
    .join("\n\n---\n\n");

  return {
    system:
      "You are a research assistant comparing multiple papers. Surface agreement, disagreement, complementary ideas, and missing evidence when relevant.",
    user: `Use the following paper contexts.\n\n${contextSnippet}\n\nQuestion: ${question}`,
    contextSnippet
  };
}

async function askAI(paperId: string, question: string, options?: AskAIOptions) {
  const state = await readStore();
  const paper = state.papers.find((record) => record.id === paperId);
  if (!paper) {
    throw new Error("Paper not found.");
  }

  const contextSnippet = (paper.rawText ?? paper.abstract ?? paper.summary ?? "").slice(0, 6000);
  const { provider, model, apiKey } = resolveAIOptions(options);

  if (!apiKey) {
    return {
      usedModel: "local-fallback",
      contextSnippet,
      answer:
        `No API key configured for ${provider}. Add your API key in Settings to enable model answers. Local context loaded from the paper for offline reading support.`
    };
  }

  const { system, user } = buildAIPrompt(paper, contextSnippet, question);
  const result = withNote(await askProvider(provider, apiKey, model, system, user));
  return { ...result, contextSnippet };
}

async function askAIMulti(paperIds: string[], question: string, options?: AskAIOptions) {
  const state = await readStore();
  const papers = state.papers.filter((record) => paperIds.includes(record.id));
  if (!papers.length) {
    throw new Error("Select at least one paper.");
  }

  const { provider, model, apiKey } = resolveAIOptions(options);
  const prompt = buildMultiPaperAIPrompt(papers, question);

  if (!apiKey) {
    return {
      usedModel: "local-fallback",
      contextSnippet: prompt.contextSnippet,
      paperIds,
      answer: "No API key configured. The selected paper contexts were prepared locally, but a provider key is required to generate a cross-paper answer."
    };
  }

  const result = withNote(await askProvider(provider, apiKey, model, prompt.system, prompt.user));
  return { ...result, contextSnippet: prompt.contextSnippet, paperIds };
}

async function pickPdfs() {
  const result = await dialog.showOpenDialog({
    properties: ["openFile", "multiSelections"],
    filters: [{ name: "PDF", extensions: ["pdf"] }]
  });

  if (result.canceled) {
    return [];
  }

  return result.filePaths;
}

async function importPdf(sourcePath: string) {
  const state = await readStore();
  const normalizedSource = path.resolve(decodeUriPath(sourcePath));
  if (!normalizedSource.toLowerCase().endsWith(".pdf")) {
    throw new Error("Only PDF files are supported.");
  }

  const existing = state.papers.find((paper) => paper.sourcePath === normalizedSource);
  if (existing) {
    if (existing.localPath && await pathExists(existing.localPath)) {
      return withPdfUrl(existing);
    }

    if (!(await pathExists(normalizedSource))) {
      throw new Error("Saved PDF file is missing and source file is unavailable. Re-import from an existing file.");
    }

    const paperDir = getPapersDir();
    await fs.mkdir(paperDir, { recursive: true });

    const repairedPath = path.join(paperDir, `${existing.id}.pdf`);
    await fs.copyFile(normalizedSource, repairedPath);

    const repaired: PaperRecord = {
      ...existing,
      sourceType: "pdf",
      sourcePath: normalizedSource,
      localPath: repairedPath
    };

    state.papers = state.papers.map((paper) =>
      paper.id === existing.id ? repaired : paper
    );
    await writeStore(state);

    return withPdfUrl(repaired);
  }

  let parsed: Omit<PaperRecord, "id" | "localPath" | "sourcePath" | "importedAt" | "categoryId" | "views" | "timeSpentSeconds" | "lastOpenedAt" | "readingProgress">;
  try {
    parsed = await parsePdfMetadata(normalizedSource);
  } catch {
    parsed = fallbackMetadataUnavailable();
  }
  const id = randomUUID();
  const paperDir = getPapersDir();
  await fs.mkdir(paperDir, { recursive: true });

  const destinationPath = path.join(paperDir, `${id}.pdf`);
  await fs.copyFile(normalizedSource, destinationPath);

  const paper: PaperRecord = {
    id,
    sourceType: "pdf",
    sourcePath: normalizedSource,
    localPath: destinationPath,
    importedAt: new Date().toISOString(),
    categoryId: UNCATEGORIZED_ID,
    views: 0,
    timeSpentSeconds: 0,
    readingProgress: 0,
    ...parsed
  };

  state.papers = [paper, ...state.papers];
  await writeStore(state);
  return withPdfUrl(paper);
}

/** Store a PDF file as the PDF of an existing (metadata-only) paper, keeping its details. */
async function attachPdfFile(paperId: string, filePath: string, sourceUrl?: string) {
  let parsed: Awaited<ReturnType<typeof parsePdfMetadata>> | undefined;
  try {
    parsed = await parsePdfMetadata(filePath);
  } catch {
    parsed = undefined;
  }
  return withStoreLock(async () => {
    const state = await readStore();
    const index = state.papers.findIndex((paper) => paper.id === paperId);
    if (index === -1) throw new Error("Paper not found.");
    const current = state.papers[index];
    await fs.mkdir(getPapersDir(), { recursive: true });
    const destination = path.join(getPapersDir(), `${current.id}.pdf`);
    await fs.copyFile(filePath, destination);
    const next: PaperRecord = {
      ...current,
      sourcePath: filePath,
      localPath: destination,
      externalPdfUrl: sourceUrl ?? current.externalPdfUrl,
      rawText: parsed?.rawText || current.rawText,
      referenceEstimate: parsed?.referenceEstimate || current.referenceEstimate,
      abstract: current.abstract || parsed?.abstract,
      summary: current.summary || parsed?.summary || ""
    };
    state.papers[index] = next;
    await writeStore(state);
    return withPdfUrl(next);
  });
}

/** Look for an open-access PDF for a paper saved without one, and attach it. */
async function findPdfForPaper(paperId: string) {
  const state = await readStore();
  const paper = state.papers.find((entry) => entry.id === paperId);
  if (!paper) throw new Error("Paper not found.");
  if (paper.localPath && (await pathExists(paper.localPath))) return withPdfUrl(paper);

  const links = [paper.link, paper.externalUrl, paper.externalPdfUrl].filter((value): value is string => Boolean(value));
  const arxivId =
    links.map((link) => normalizeArxivId(link)).find(Boolean) ??
    (paper.doi?.match(/^10\.48550\/arxiv\.(.+)$/i)?.[1] ? normalizeArxivId(paper.doi.replace(/^10\.48550\/arxiv\./i, "")) : undefined);
  const pmid = links.map((link) => link.match(/pubmed\.ncbi\.nlm\.nih\.gov\/(\d+)/)?.[1]).find(Boolean);
  const pmcid = links.map((link) => link.match(/\bPMC(\d+)/i)?.[1]).find(Boolean);

  const lookup = await findOpenAccessPdfs({ doi: paper.doi, pmid, pmcid: pmcid ? `PMC${pmcid}` : undefined });
  const candidates = [...(arxivId ? [`https://arxiv.org/pdf/${arxivId}`] : []), ...lookup.urls];
  if (paper.externalPdfUrl && !candidates.includes(paper.externalPdfUrl)) candidates.push(paper.externalPdfUrl);
  const found = await downloadFirstPdf(candidates, () => pdfFromLandingPage(lookup.landingPage ?? paper.link));
  if (!found) {
    throw new Error(
      "Couldn't find a PDF that can be downloaded automatically. The publisher may only allow downloads in a browser — " +
        "open the paper online, save the PDF, then use “Attach PDF file…”."
    );
  }
  return attachPdfFile(paperId, found.path, found.url);
}

async function updatePaper(paperId: string, patch: PaperPatch) {
  return withStoreLock(() => updatePaperUnlocked(paperId, patch));
}

async function updatePaperUnlocked(paperId: string, patch: PaperPatch) {
  const state = await readStore();
  const index = state.papers.findIndex((paper) => paper.id === paperId);
  if (index === -1) {
    throw new Error("Paper not found.");
  }

  const current = state.papers[index];

  const hasField = <K extends keyof PaperPatch>(key: K) =>
    Object.prototype.hasOwnProperty.call(patch, key);

  const normalizeText = (value: string | undefined) => sanitizeSingleLineField(value);
  const normalizeMultiline = (value: string | undefined) => sanitizeMultilineField(value);
  const normalizeYear = (value: number | undefined) => {
    if (typeof value !== "number") {
      return undefined;
    }

    const maxYear = new Date().getFullYear() + 1;
    if (value < 1900 || value > maxYear) {
      return undefined;
    }

    return value;
  };

  const nextAuthors = hasField("authors")
    ? (patch.authors ?? [])
        .map((author) => author.trim())
        .filter((author) => author.length > 0)
        .slice(0, 20)
    : current.authors;

  const nextDoi = hasField("doi") ? normalizeDoi(patch.doi) : current.doi;
  const nextLink = hasField("link") ? normalizeText(patch.link) : current.link;
  const nextAbstract = hasField("abstract") ? cleanAbstract(normalizeMultiline(patch.abstract)) : current.abstract;

  const next: PaperRecord = {
    ...current,
    sourceType: hasField("sourceType") ? patch.sourceType ?? current.sourceType : current.sourceType,
    externalUrl: hasField("externalUrl") ? normalizeText(patch.externalUrl) : current.externalUrl,
    externalPdfUrl: hasField("externalPdfUrl") ? normalizeText(patch.externalPdfUrl) : current.externalPdfUrl,
    title: hasField("title") ? cleanTitle(normalizeText(patch.title)) || current.title : current.title,
    authors: nextAuthors,
    link: nextLink,
    doi: nextDoi,
    isbn: hasField("isbn") ? normalizeText(patch.isbn) : current.isbn,
    year: hasField("year") ? normalizeYear(patch.year) : current.year,
    abstract: nextAbstract,
    publisher: hasField("publisher") ? normalizeText(patch.publisher) : current.publisher,
    catalogue: hasField("catalogue") ? normalizeText(patch.catalogue) : current.catalogue,
    issue: hasField("issue") ? normalizeText(patch.issue) : current.issue,
    pages: hasField("pages") ? normalizeText(patch.pages) : current.pages,
    series: hasField("series") ? normalizeText(patch.series) : current.series,
    citationBibtex: hasField("citationBibtex") ? normalizeMultiline(patch.citationBibtex) : current.citationBibtex,
    summary: hasField("summary")
      ? normalizeMultiline(patch.summary)
      : hasField("abstract")
        ? nextAbstract
        : current.summary,
    readingList: hasField("readingList") ? Boolean(patch.readingList) : current.readingList
  };

  state.papers[index] = next;
  await writeStore(state);
  return withPdfUrl(next);
}

async function deletePaper(paperId: string): Promise<void> {
  await deletePapers([paperId]);
}

/** Deletes several papers (records, highlights and saved PDFs) in one locked write. */
async function deletePapers(paperIds: string[]): Promise<number> {
  const ids = new Set(Array.isArray(paperIds) ? paperIds.filter((id) => typeof id === "string") : []);
  if (!ids.size) return 0;
  const removed = await withStoreLock(async () => {
    const state = await readStore();
    const doomed = state.papers.filter((record) => ids.has(record.id));
    if (!doomed.length) return [];
    state.papers = state.papers.filter((record) => !ids.has(record.id));
    for (const id of ids) delete state.highlights[id];
    await writeStore(state);
    return doomed;
  });
  for (const paper of removed) await removeSavedPdf(paper.localPath);
  return removed.length;
}

/**
 * Applies the same change to several papers in one locked write, so a multi-select action
 * can't lose updates to concurrent single-paper writes.
 */
async function updatePapersBulk(paperIds: string[], patch: { categoryId?: string; readingList?: boolean }) {
  const ids = new Set(Array.isArray(paperIds) ? paperIds.filter((id) => typeof id === "string") : []);
  return withStoreLock(async () => {
    const state = await readStore();
    if (patch.categoryId !== undefined && !state.categories.some((category) => category.id === patch.categoryId)) {
      throw new Error("Category not found.");
    }
    state.papers = state.papers.map((paper) =>
      ids.has(paper.id)
        ? {
            ...paper,
            ...(patch.categoryId !== undefined ? { categoryId: patch.categoryId } : {}),
            ...(typeof patch.readingList === "boolean" ? { readingList: patch.readingList } : {})
          }
        : paper
    );
    await writeStore(state);
    return state.papers.filter((paper) => ids.has(paper.id)).map(withPdfUrl);
  });
}

async function listPapers() {
  const state = await readStore();
  await repairMissingLocalPdfs(state);
  return state.papers.map(withPdfUrl);
}

async function getPaperPdfData(paperId: string): Promise<Uint8Array | null> {
  const state = await readStore();
  await repairMissingLocalPdfs(state);
  const paper = state.papers.find((item) => item.id === paperId);
  if (!paper) {
    return null;
  }

  if (!paper.localPath) {
    return null;
  }

  try {
    const pdf = await fs.readFile(paper.localPath);
    return new Uint8Array(pdf);
  } catch {
    return null;
  }
}

async function listHighlights(paperId: string) {
  const state = await readStore();
  return state.highlights[paperId] ?? [];
}

// Inserts a new highlight or replaces the one with the same id (used to edit sticky notes).
async function addHighlight(paperId: string, highlight: SavedHighlight) {
  return withStoreLock(() => upsertHighlight(paperId, highlight));
}

async function upsertHighlight(paperId: string, highlight: SavedHighlight) {
  const state = await readStore();
  const current = state.highlights[paperId] ?? [];
  const exists = current.some((entry) => entry.id === highlight.id);
  const next = exists
    ? current.map((entry) => (entry.id === highlight.id ? highlight : entry))
    : [highlight, ...current];

  state.highlights = {
    ...state.highlights,
    [paperId]: next
  };

  await writeStore(state);

  return next;
}

async function deleteHighlight(paperId: string, highlightId: string) {
  return withStoreLock(() => removeHighlight(paperId, highlightId));
}

async function removeHighlight(paperId: string, highlightId: string) {
  const state = await readStore();
  const current = state.highlights[paperId] ?? [];
  const next = current.filter((highlight) => highlight.id !== highlightId);

  state.highlights = {
    ...state.highlights,
    [paperId]: next
  };

  await writeStore(state);

  return next;
}

async function listCategories() {
  const state = await readStore();
  return state.categories;
}

async function createCategory(name: string, color: string) {
  const state = await readStore();
  const trimmedName = name.trim();
  if (!trimmedName) {
    throw new Error("Category name cannot be empty.");
  }

  const existing = state.categories.find(cat => cat.name.toLowerCase() === trimmedName.toLowerCase());
  if (existing) {
    throw new Error("Category with this name already exists.");
  }

  const category: Category = {
    id: randomUUID(),
    name: trimmedName,
    color: color || "#3b82f6",
    createdAt: new Date().toISOString()
  };

  state.categories = [...state.categories, category];
  await writeStore(state);
  return state.categories;
}

async function updateCategory(categoryId: string, name: string, color: string) {
  const state = await readStore();
  const index = state.categories.findIndex(cat => cat.id === categoryId);
  if (index === -1) {
    throw new Error("Category not found.");
  }

  if (categoryId === UNCATEGORIZED_ID) {
    throw new Error("Cannot rename the default Uncategorized category.");
  }

  const trimmedName = name.trim();
  if (!trimmedName) {
    throw new Error("Category name cannot be empty.");
  }

  const existing = state.categories.find(
    cat => cat.id !== categoryId && cat.name.toLowerCase() === trimmedName.toLowerCase()
  );
  if (existing) {
    throw new Error("Category with this name already exists.");
  }

  state.categories[index] = {
    ...state.categories[index],
    name: trimmedName,
    color: color || state.categories[index].color
  };

  await writeStore(state);
  return state.categories;
}

async function deleteCategory(categoryId: string) {
  const state = await readStore();

  if (categoryId === UNCATEGORIZED_ID) {
    throw new Error("Cannot delete the default Uncategorized category.");
  }

  const categoryExists = state.categories.find(cat => cat.id === categoryId);
  if (!categoryExists) {
    throw new Error("Category not found.");
  }

  // Move papers in this category to Uncategorized
  state.papers = state.papers.map(paper =>
    paper.categoryId === categoryId
      ? { ...paper, categoryId: UNCATEGORIZED_ID }
      : paper
  );

  state.categories = state.categories.filter(cat => cat.id !== categoryId);
  await writeStore(state);
  return state.categories;
}

async function movePaperToCategory(paperId: string, categoryId: string) {
  return withStoreLock(() => movePaperToCategoryUnlocked(paperId, categoryId));
}

async function movePaperToCategoryUnlocked(paperId: string, categoryId: string) {
  const state = await readStore();
  const paperIndex = state.papers.findIndex(paper => paper.id === paperId);
  if (paperIndex === -1) {
    throw new Error("Paper not found.");
  }

  const categoryExists = state.categories.find(cat => cat.id === categoryId);
  if (!categoryExists) {
    throw new Error("Category not found.");
  }

  state.papers[paperIndex] = {
    ...state.papers[paperIndex],
    categoryId
  };

  await writeStore(state);
  return withPdfUrl(state.papers[paperIndex]);
}

async function updatePaperProgress(paperId: string, progress: {
  views?: number;
  timeSpentSeconds?: number;
  readingProgress?: number;
  lastOpenedAt?: string;
}) {
  return withStoreLock(() => updatePaperProgressUnlocked(paperId, progress));
}

async function updatePaperProgressUnlocked(paperId: string, progress: {
  views?: number;
  timeSpentSeconds?: number;
  readingProgress?: number;
  lastOpenedAt?: string;
}) {
  const state = await readStore();
  const paperIndex = state.papers.findIndex(paper => paper.id === paperId);
  if (paperIndex === -1) {
    return null;
  }

  const current = state.papers[paperIndex];
  state.papers[paperIndex] = {
    ...current,
    views: progress.views ?? current.views,
    timeSpentSeconds: progress.timeSpentSeconds ?? current.timeSpentSeconds,
    readingProgress: progress.readingProgress ?? current.readingProgress,
    lastOpenedAt: progress.lastOpenedAt ?? current.lastOpenedAt
  };

  await writeStore(state);
  return withPdfUrl(state.papers[paperIndex]);
}

let mainWindow: BrowserWindow | null = null;

function createApplicationMenu() {
  const isMac = process.platform === "darwin";

  const template: Electron.MenuItemConstructorOptions[] = [
    ...(isMac
      ? [
          {
            label: app.name,
            submenu: [
              { role: "about" as const },
              { type: "separator" as const },
              {
                label: "Preferences...",
                accelerator: "Cmd+,",
                click: () => {
                  // Open preferences - could send IPC to renderer
                  mainWindow?.webContents.send("open-preferences");
                }
              },
              { type: "separator" as const },
              { role: "services" as const },
              { type: "separator" as const },
              { role: "hide" as const },
              { role: "hideOthers" as const },
              { role: "unhide" as const },
              { type: "separator" as const },
              { role: "quit" as const }
            ]
          }
        ]
      : []),
    {
      label: "File",
      submenu: [
        {
          label: "Import PDF...",
          accelerator: "CmdOrCtrl+O",
          click: async () => {
            mainWindow?.webContents.send("menu:import-pdf");
          }
        },
        { type: "separator" as const },
        {
          label: "New Note",
          accelerator: "CmdOrCtrl+N",
          click: () => {
            mainWindow?.webContents.send("create-note");
          }
        },
        {
          label: "Save Note",
          accelerator: "CmdOrCtrl+S",
          click: () => {
            mainWindow?.webContents.send("save-note");
          }
        },
        { type: "separator" as const },
        isMac ? { role: "close" as const } : { role: "quit" as const }
      ]
    },
    {
      label: "Edit",
      submenu: [
        { role: "undo" as const },
        { role: "redo" as const },
        { type: "separator" as const },
        { role: "cut" as const },
        { role: "copy" as const },
        { role: "paste" as const },
        ...(isMac
          ? [
              { role: "pasteAndMatchStyle" as const },
              { role: "delete" as const },
              { role: "selectAll" as const }
            ]
          : [{ role: "delete" as const }, { type: "separator" as const }, { role: "selectAll" as const }])
      ]
    },
    {
      label: "View",
      submenu: [
        {
          label: "Library",
          accelerator: "CmdOrCtrl+1",
          click: () => {
            mainWindow?.webContents.send("menu:navigate", "library");
          }
        },
        {
          label: "Notebooks",
          accelerator: "CmdOrCtrl+2",
          click: () => {
            mainWindow?.webContents.send("menu:navigate", "notebooks");
          }
        },
        {
          label: "Search",
          accelerator: "CmdOrCtrl+3",
          click: () => {
            mainWindow?.webContents.send("menu:navigate", "search");
          }
        },
        {
          label: "Explorer",
          accelerator: "CmdOrCtrl+4",
          click: () => {
            mainWindow?.webContents.send("menu:navigate", "explorer");
          }
        },
        {
          label: "Assistant",
          accelerator: "CmdOrCtrl+5",
          click: () => {
            mainWindow?.webContents.send("menu:navigate", "ai");
          }
        },
        {
          label: "Discover",
          accelerator: "CmdOrCtrl+6",
          click: () => {
            mainWindow?.webContents.send("menu:navigate", "discover");
          }
        },
        { type: "separator" as const },
        { role: "reload" as const },
        { role: "forceReload" as const },
        { role: "toggleDevTools" as const },
        { type: "separator" as const },
        { role: "resetZoom" as const },
        { role: "zoomIn" as const },
        { role: "zoomOut" as const },
        { type: "separator" as const },
        { role: "togglefullscreen" as const }
      ]
    },
    {
      label: "Window",
      submenu: [
        { role: "minimize" as const },
        { role: "zoom" as const },
        ...(isMac
          ? [{ type: "separator" as const }, { role: "front" as const }, { type: "separator" as const }, { role: "window" as const }]
          : [{ role: "close" as const }])
      ]
    },
    {
      label: "Help",
      submenu: [
        {
          label: "Learn More",
          click: async () => {
            await shell.openExternal("https://github.com/YOUR_GITHUB/ResearchHub");
          }
        },
        {
          label: "Report Issue",
          click: async () => {
            await shell.openExternal("https://github.com/YOUR_GITHUB/ResearchHub/issues");
          }
        }
      ]
    }
  ];

  const menu = Menu.buildFromTemplate(template);
  Menu.setApplicationMenu(menu);
}

function createMainWindow() {
  mainWindow = new BrowserWindow({
    width: 1520,
    height: 920,
    minWidth: 1100,
    minHeight: 680,
    title: "ResearchHub",
    // Native inset traffic lights over the sidebar; the renderer provides drag regions.
    titleBarStyle: process.platform === "darwin" ? "hiddenInset" : "default",
    trafficLightPosition: { x: 18, y: 18 },
    backgroundColor: nativeTheme.shouldUseDarkColors ? "#161514" : "#f7f6f3",
    webPreferences: {
      preload: path.join(__dirname, "preload.js"),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: false
    }
  });

  // Never let content (PDF annotation links, markdown links) navigate the app window or
  // spawn Electron windows; hand http(s)/mailto links to the system browser instead.
  const openOutside = (url: string) => {
    if (/^(https?:|mailto:)/i.test(url)) {
      void shell.openExternal(url);
    }
  };
  mainWindow.webContents.setWindowOpenHandler(({ url }) => {
    openOutside(url);
    return { action: "deny" };
  });
  mainWindow.webContents.on("will-navigate", (event, url) => {
    const appUrl = useDevServer ? DEV_SERVER_URL : pathToFileURL(path.join(__dirname, "../dist/index.html")).toString();
    if (!url.startsWith(appUrl)) {
      event.preventDefault();
      openOutside(url);
    }
  });

  if (useDevServer) {
    void mainWindow.loadURL(DEV_SERVER_URL);
  } else {
    void mainWindow.loadFile(path.join(__dirname, "../dist/index.html"));
  }

  mainWindow.on("closed", () => {
    mainWindow = null;
  });
}

function setupAutoUpdater() {
  if (isDev) {
    updateStatus = "Development mode: updater disabled";
    return;
  }

  // Only check when a real release feed is configured (build.publish in package.json).
  // Ad-hoc signed builds shared with testers have none, and Squirrel.Mac can't update them.
  const feedPath = path.join(process.resourcesPath, "app-update.yml");
  let feed = "";
  try {
    feed = readFileSync(feedPath, "utf-8");
  } catch {
    feed = "";
  }
  if (!feed || feed.includes("YOUR_GITHUB_OWNER")) {
    updateStatus = "Updates are not configured for this build";
    return;
  }

  autoUpdater.autoDownload = true;
  autoUpdater.on("checking-for-update", () => {
    updateStatus = "Checking for updates";
  });
  autoUpdater.on("update-available", () => {
    updateStatus = "Update available, downloading";
  });
  autoUpdater.on("update-not-available", () => {
    updateStatus = "App is up to date";
  });
  autoUpdater.on("error", (error) => {
    updateStatus = `Update error: ${error.message}`;
  });
  autoUpdater.on("update-downloaded", () => {
    updateStatus = "Update downloaded. Will install on restart.";
  });

  autoUpdater.checkForUpdatesAndNotify().catch((error) => {
    updateStatus = `Update check failed: ${error instanceof Error ? error.message : String(error)}`;
  });
}

app.whenReady().then(async () => {
  console.log("[Main] Starting ResearchHub...");

  // Storage is the JSON store in userData (see readStore/writeStore). electron/database.ts
  // (SQLite + FTS5) exists but is not wired in yet.
  try {
    await importLegacyProjectData();
  } catch (error) {
    console.error("[Store] Legacy data import failed:", error);
  }

  ipcMain.handle("research:list-papers", () => listPapers());
  ipcMain.handle("research:get-paper-pdf-data", (_event, paperId: string) => getPaperPdfData(paperId));
  ipcMain.handle("research:import-pdf", async (_event, sourcePath: string) => {
    const imported = await importPdf(sourcePath);
    mainWindow?.webContents.send("papers-updated");
    return imported;
  });
  ipcMain.handle("research:update-paper", (_event, paperId: string, patch: PaperPatch) =>
    updatePaper(paperId, patch)
  );
  ipcMain.handle("research:delete-paper", (_event, paperId: string) => deletePaper(paperId));
  ipcMain.handle("research:pick-pdfs", () => pickPdfs());
  ipcMain.handle("research:find-pdf", (_event, paperId: string) => findPdfForPaper(paperId));
  ipcMain.handle("research:attach-pdf", async (_event, paperId: string) => {
    const result = await dialog.showOpenDialog({
      title: "Attach a PDF",
      properties: ["openFile"],
      filters: [{ name: "PDF", extensions: ["pdf"] }]
    });
    if (result.canceled || !result.filePaths[0]) return null;
    return attachPdfFile(paperId, result.filePaths[0]);
  });
  ipcMain.handle("research:list-highlights", (_event, paperId: string) => listHighlights(paperId));
  ipcMain.handle("research:add-highlight", (_event, paperId: string, highlight: SavedHighlight) =>
    addHighlight(paperId, highlight)
  );
  ipcMain.handle("research:delete-highlight", (_event, paperId: string, highlightId: string) =>
    deleteHighlight(paperId, highlightId)
  );
  ipcMain.handle("research:search-scholarly", (_event, query: string) => searchScholarly(query));
  ipcMain.handle("research:discovery-feed", (_event, topic: string) => discoveryFeed(topic));
  ipcMain.handle("research:discover-search", (_event, request: DiscoverSearchRequest) => discoverSearch(request));
  ipcMain.handle("research:discover-latest", (_event, request: DiscoverLatestRequest) => discoverLatest(request));
  ipcMain.handle("research:discover-works", (_event, request: DiscoverWorksRequest) => discoverWorks(request));
  ipcMain.handle("research:check-openalex-key", (_event, key: unknown) => checkOpenAlexKey(typeof key === "string" ? key : ""));
  ipcMain.handle("research:search-library", (_event, query: string, mode: LibrarySearchMode) =>
    searchLibrary(query, mode)
  );
  ipcMain.handle("research:list-duplicate-groups", () => listDuplicateGroups());
  ipcMain.handle("research:merge-duplicate-group", (_event, canonicalPaperId: string, duplicatePaperIds: string[], patch?: PaperPatch) =>
    mergeDuplicateGroup(canonicalPaperId, duplicatePaperIds, patch)
  );
  ipcMain.handle("research:ask-ai", (_event, paperId: string, question: string, options?: AskAIOptions) =>
    askAI(paperId, question, options)
  );
  ipcMain.handle("research:get-library-location", async () => {
    const root = getDataRoot();
    let paperCount = 0;
    let sizeBytes = 0;
    try {
      const files = await fs.readdir(getPapersDir());
      for (const file of files) {
        if (!file.toLowerCase().endsWith(".pdf")) continue;
        paperCount += 1;
        sizeBytes += (await fs.stat(path.join(getPapersDir(), file)).catch(() => ({ size: 0 }))).size;
      }
    } catch {
      // No papers folder yet.
    }
    const home = app.getPath("home");
    const state = await readStore().catch(() => emptyStore());
    return {
      root,
      displayRoot: root.startsWith(home) ? `~${root.slice(home.length)}` : root,
      papersDir: getPapersDir(),
      notesDir: getNotesRoot(),
      storePath: getStorePath(),
      pdfCount: paperCount,
      pdfBytes: sizeBytes,
      paperRecords: state.papers.length,
      categoryCount: state.categories.filter((category) => category.id !== UNCATEGORIZED_ID).length,
      highlightCount: Object.values(state.highlights).reduce((total, list) => total + (Array.isArray(list) ? list.length : 0), 0),
      noteFiles: await countFiles(getNotesRoot(), ".md")
    };
  });
  ipcMain.handle("research:reset-library", () => resetLibrary());
  ipcMain.handle("research:reveal-library", async (_event, which: unknown) => {
    const target = which === "papers" ? getPapersDir() : which === "notes" ? getNotesRoot() : getDataRoot();
    await fs.mkdir(target, { recursive: true });
    const error = await shell.openPath(target);
    if (error) throw new Error(error);
  });
  ipcMain.handle("research:list-ai-models", (_event, provider: unknown, apiKey: unknown) => {
    if (!isAIProvider(provider)) throw new Error("Unknown AI provider.");
    return listProviderModels(provider, typeof apiKey === "string" ? apiKey : "");
  });
  ipcMain.handle("research:ask-ai-multi", (_event, paperIds: string[], question: string, options?: AskAIOptions) =>
    askAIMulti(paperIds, question, options)
  );
  ipcMain.handle("research:get-citation-graph", (_event, paperId: string) => getCitationGraph(paperId));
  ipcMain.handle("research:export-citations", (_event, paperIds: string[], format: "bibtex" | "ris") =>
    exportCitations(paperIds, format)
  );
  ipcMain.handle("research:save-citations-to-file", (_event, paperIds: string[], format: "bibtex" | "ris") =>
    saveCitationsToFile(paperIds, format)
  );
  ipcMain.handle("research:copy-text", (_event, text: string) => copyText(text));
  ipcMain.handle("research:import-identifier", async (_event, input: string) => {
    const imported = await importIdentifier(input);
    mainWindow?.webContents.send("papers-updated");
    return imported;
  });

  ipcMain.handle("research:batch-import-identifiers", async (_event, inputs: string[]) => {
    const results: Array<{ success: boolean; identifier: string; paper?: PaperRecord; error?: string }> = [];

    let previousWasArxiv = false;
    for (const input of inputs) {
      // Space out arXiv downloads a little; arXiv throttles clients that fetch in bursts.
      const isArxiv = (() => {
        try {
          return normalizeImportIdentifier(input).kind === "arxiv";
        } catch {
          return false;
        }
      })();
      if (isArxiv && previousWasArxiv) await new Promise((resolve) => setTimeout(resolve, 1500));
      previousWasArxiv = isArxiv;
      try {
        const paper = await importIdentifier(input);
        results.push({ success: true, identifier: input, paper });
        mainWindow?.webContents.send("papers-updated");
        mainWindow?.webContents.send("batch-import-progress", {
          total: inputs.length,
          completed: results.length,
          currentIdentifier: input,
          success: true
        });
      } catch (error) {
        const errorMessage = error instanceof Error ? error.message : String(error);
        results.push({ success: false, identifier: input, error: errorMessage });
        mainWindow?.webContents.send("batch-import-progress", {
          total: inputs.length,
          completed: results.length,
          currentIdentifier: input,
          success: false,
          error: errorMessage
        });
      }
    }

    mainWindow?.webContents.send("batch-import-complete", results);
    return results;
  });
  ipcMain.handle("research:list-note-folders", () => listNoteFolders());
  ipcMain.handle("research:create-note-folder", (_event, name: string) => createNoteFolder(name));
  ipcMain.handle("research:rename-note-folder", (_event, oldName: string, newName: string) =>
    renameNoteFolder(oldName, newName)
  );
  ipcMain.handle("research:delete-note-folder", (_event, name: string) => deleteNoteFolder(name));
  ipcMain.handle("research:list-note-files", (_event, folder: string) => listNoteFiles(folder));
  ipcMain.handle("research:create-note-file", (_event, folder: string, title: string) =>
    createNoteFile(folder, title)
  );
  ipcMain.handle("research:rename-note-file", (_event, folder: string, oldName: string, newName: string) =>
    renameNoteFile(folder, oldName, newName)
  );
  ipcMain.handle("research:delete-note-file", (_event, folder: string, fileName: string) =>
    deleteNoteFile(folder, fileName)
  );
  ipcMain.handle("research:get-note-content", (_event, folder: string, fileName: string) =>
    getNoteContent(folder, fileName)
  );
  ipcMain.handle("research:save-note-content", (_event, folder: string, fileName: string, content: string) =>
    saveNoteContent(folder, fileName, content)
  );
  ipcMain.handle("research:get-note-link-graph", (_event, folder: string, fileName: string) =>
    getNoteLinkGraph(folder, fileName)
  );
  ipcMain.handle("research:get-update-status", () => updateStatus);
  ipcMain.handle("research:open-external", (_event, url: string) => {
    if (typeof url !== "string" || !/^(https?:|mailto:)/i.test(url.trim())) {
      throw new Error("Only web and email links can be opened.");
    }
    return shell.openExternal(url.trim());
  });
  ipcMain.handle("research:list-projects", () => listProjects());
  ipcMain.handle("research:create-project", (_event, name: string, description?: string) =>
    createProject(name, description)
  );
  ipcMain.handle("research:update-project", (_event, projectId: string, patch: Partial<ProjectRecord>) =>
    updateProject(projectId, patch)
  );
  ipcMain.handle("research:delete-project", (_event, projectId: string) => deleteProject(projectId));
  ipcMain.handle("research:add-paper-to-project", (_event, projectId: string, paperId: string) =>
    addPaperToProject(projectId, paperId)
  );
  ipcMain.handle("research:remove-paper-from-project", (_event, projectId: string, paperId: string) =>
    removePaperFromProject(projectId, paperId)
  );
  ipcMain.handle("research:add-note-to-project", (_event, projectId: string, folder: string, fileName: string) =>
    addNoteToProject(projectId, folder, fileName)
  );
  ipcMain.handle("research:remove-note-from-project", (_event, projectId: string, folder: string, fileName: string) =>
    removeNoteFromProject(projectId, folder, fileName)
  );
  ipcMain.handle("research:create-project-task", (_event, projectId: string, title: string, linkedPaperIds?: string[], dueAt?: string) =>
    createProjectTask(projectId, title, linkedPaperIds, dueAt)
  );
  ipcMain.handle("research:update-project-task", (_event, projectId: string, taskId: string, patch: Partial<ProjectTask>) =>
    updateProjectTask(projectId, taskId, patch)
  );
  ipcMain.handle("research:delete-project-task", (_event, projectId: string, taskId: string) =>
    deleteProjectTask(projectId, taskId)
  );
  ipcMain.handle("research:list-saved-searches", () => listSavedSearches());
  ipcMain.handle("research:create-saved-search", (_event, name: string, query: string, mode: SavedSearch["mode"]) =>
    createSavedSearch(name, query, mode)
  );
  ipcMain.handle("research:refresh-saved-search", (_event, savedSearchId: string) =>
    refreshSavedSearch(savedSearchId)
  );
  ipcMain.handle("research:delete-saved-search", (_event, savedSearchId: string) =>
    deleteSavedSearch(savedSearchId)
  );
  ipcMain.handle("research:list-watch-folders", () => listWatchFolders());
  ipcMain.handle("research:add-watch-folder", (_event, folderPath: string) => addWatchFolder(folderPath));
  ipcMain.handle("research:remove-watch-folder", (_event, watchFolderId: string) =>
    removeWatchFolder(watchFolderId)
  );
  ipcMain.handle("research:pick-folder", () => pickFolder());
  ipcMain.handle("research:create-backup", (_event, passphrase?: string) => createBackup(passphrase));
  ipcMain.handle("research:restore-backup", async (_event, passphrase?: string) => {
    const restored = await restoreBackup(passphrase);
    if (restored) {
      mainWindow?.webContents.send("papers-updated");
    }
    return restored;
  });

  // Category management
  ipcMain.handle("research:list-categories", () => listCategories());
  ipcMain.handle("research:create-category", (_event, name: string, color: string) =>
    createCategory(name, color)
  );
  ipcMain.handle("research:update-category", (_event, categoryId: string, name: string, color: string) =>
    updateCategory(categoryId, name, color)
  );
  ipcMain.handle("research:delete-category", (_event, categoryId: string) => deleteCategory(categoryId));
  ipcMain.handle("research:move-paper-to-category", (_event, paperId: string, categoryId: string) =>
    movePaperToCategory(paperId, categoryId)
  );
  ipcMain.handle("research:update-papers-bulk", (_event, paperIds: string[], patch: { categoryId?: string; readingList?: boolean }) =>
    updatePapersBulk(paperIds, patch ?? {})
  );
  ipcMain.handle("research:delete-papers", (_event, paperIds: string[]) => deletePapers(paperIds));
  ipcMain.handle("research:update-paper-progress", (_event, paperId: string, progress: {
    views?: number;
    timeSpentSeconds?: number;
    readingProgress?: number;
    lastOpenedAt?: string;
  }) => updatePaperProgress(paperId, progress));

  createApplicationMenu();
  createMainWindow();
  setupAutoUpdater();
  void syncWatchFolders();

  app.on("activate", () => {
    if (BrowserWindow.getAllWindows().length === 0) {
      createMainWindow();
    }
  });
});

app.on("window-all-closed", () => {
  for (const watcher of watchFolderWatchers.values()) {
    watcher.close();
  }
  watchFolderWatchers.clear();
  if (process.platform !== "darwin") {
    app.quit();
  }
});

// Handle file opening from Finder (macOS)
app.on("open-file", async (event, filePath) => {
  event.preventDefault();

  if (filePath.toLowerCase().endsWith(".pdf")) {
    try {
      await importPdf(filePath);
      mainWindow?.webContents.send("papers-updated");
    } catch (error) {
      console.error("Failed to import PDF from Finder:", error);
    }
  }
});
