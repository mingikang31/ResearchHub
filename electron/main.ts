import { app, BrowserWindow, dialog, ipcMain, shell, Menu } from "electron";
import path from "node:path";
import fs from "node:fs/promises";
import { randomUUID } from "node:crypto";
import { pathToFileURL } from "node:url";
import pdfParse from "pdf-parse";
import { autoUpdater } from "electron-updater";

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

type StoreShape = {
  papers: PaperRecord[];
  categories: Category[];
  highlights: Record<string, SavedHighlight[]>;
};

const isDev = !app.isPackaged;
let updateStatus = "Update check pending";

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

function getStorePath(): string {
  return path.join(getDataRoot(), "researchhub-data.json");
}

function getPapersDir(): string {
  return path.join(getDataRoot(), "papers");
}

function getProjectRoot(): string {
  const appPath = app.getAppPath();
  return isDev ? appPath : path.dirname(appPath);
}

function getDataRoot(): string {
  return path.join(getProjectRoot(), "data");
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
    if (await pathExists(paper.localPath)) {
      continue;
    }

    if (!(await pathExists(paper.sourcePath))) {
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

async function parseStoreContent(content: string, storePath: string): Promise<Partial<StoreShape>> {
  try {
    return JSON.parse(content) as Partial<StoreShape>;
  } catch {
    const recovered = extractTopLevelJsonObject(content);
    if (!recovered) {
      throw new Error("Store file is not recoverable.");
    }

    const parsed = JSON.parse(recovered) as Partial<StoreShape>;
    // Persist recovered JSON to normalize the on-disk store format.
    await fs.writeFile(storePath, `${recovered}\n`, "utf-8");
    return parsed;
  }
}

async function readStore(): Promise<StoreShape> {
  const storePath = getStorePath();
  try {
    const content = await fs.readFile(storePath, "utf-8");
    const parsed = await parseStoreContent(content, storePath);

    // Ensure default Uncategorized category exists
    const categories = Array.isArray(parsed.categories) ? parsed.categories : [];
    if (!categories.find(cat => cat.id === UNCATEGORIZED_ID)) {
      categories.unshift({
        id: UNCATEGORIZED_ID,
        name: "Uncategorized",
        color: "#94a3b8",
        createdAt: new Date().toISOString()
      });
    }

    // Migrate old papers without category to Uncategorized
    const papers = Array.isArray(parsed.papers) ? parsed.papers.map(paper => ({
      ...paper,
      categoryId: paper.categoryId ?? UNCATEGORIZED_ID,
      abstract: paper.abstract ?? paper.summary,
      views: paper.views ?? 0,
      timeSpentSeconds: paper.timeSpentSeconds ?? 0,
      readingProgress: paper.readingProgress ?? 0
    })) : [];

    return {
      papers,
      categories,
      highlights: parsed.highlights ?? {}
    };
  } catch {
    return {
      papers: [],
      categories: [{
        id: UNCATEGORIZED_ID,
        name: "Uncategorized",
        color: "#94a3b8",
        createdAt: new Date().toISOString()
      }],
      highlights: {}
    };
  }
}

async function writeStore(payload: StoreShape): Promise<void> {
  const storePath = getStorePath();
  const writeOperation = storeWriteQueue.then(async () => {
    await fs.mkdir(path.dirname(storePath), { recursive: true });
    const tempPath = `${storePath}.tmp`;
    await fs.writeFile(tempPath, JSON.stringify(payload, null, 2), "utf-8");
    await fs.rename(tempPath, storePath);
  });

  storeWriteQueue = writeOperation.catch(() => undefined);
  await writeOperation;
}

function normalizeTitle(candidate: string | undefined, fallbackText: string): string {
  const cleaned = (candidate ?? "").replace(/\s+/g, " ").trim();
  if (!cleaned || cleaned.toLowerCase() === "untitled") {
    const firstMeaningful = fallbackText
      .split("\n")
      .map((line) => line.trim())
      .find((line) => line.length > 20 && !line.toLowerCase().startsWith("abstract"));
    return firstMeaningful?.slice(0, 180) ?? "Untitled Paper";
  }
  return cleaned.slice(0, 180);
}

function extractFromFirstPageText(text: string): { title?: string; authors: string[]; abstract?: string; year?: number } {
  const lines = text
    .split("\n")
    .map((line) => line.replace(/\s+/g, " ").trim())
    .filter((line) => line.length > 0)
    .slice(0, 80);

  const titleLine = lines.find(
    (line) =>
      line.length > 12 &&
      line.length < 180 &&
      !/^\d+$/.test(line) &&
      !line.toLowerCase().startsWith("abstract") &&
      !line.toLowerCase().startsWith("keywords")
  );

  const title = titleLine;

  const titleIndex = title ? lines.indexOf(title) : -1;
  const candidateAuthorLines = lines.slice(Math.max(titleIndex + 1, 0), Math.max(titleIndex + 7, 6));
  const authorLine = candidateAuthorLines.find(
    (line) =>
      (line.includes(",") || /\band\b/i.test(line)) &&
      !line.toLowerCase().includes("university") &&
      !line.toLowerCase().includes("department")
  );

  const authors = normalizeAuthors(authorLine);

  let abstract = "";
  const abstractIndex = lines.findIndex((line) => line.toLowerCase().startsWith("abstract"));
  if (abstractIndex !== -1) {
    abstract = lines
      .slice(abstractIndex, abstractIndex + 8)
      .join(" ")
      .replace(/^abstract\s*[:\-]?\s*/i, "")
      .slice(0, 900);
  }

  return {
    title,
    authors,
    abstract: abstract || undefined,
    year: extractYear(lines.slice(0, 40).join("\n"))
  };
}

function normalizeAuthors(candidate: string | undefined): string[] {
  if (!candidate) {
    return [];
  }

  return candidate
    .split(/[,;]|\band\b/i)
    .map((value) => value.trim())
    .filter((value) => value.length > 0)
    .slice(0, 12);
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

function stripCrossrefTags(value: string | undefined): string | undefined {
  if (!value) {
    return undefined;
  }

  const cleaned = value
    .replace(/<[^>]+>/g, " ")
    .replace(/\s+/g, " ")
    .trim();

  return cleaned || undefined;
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
      title: sanitizeSingleLineField(message.title?.[0]),
      authors,
      link: sanitizeSingleLineField(message.URL),
      doi: normalizeDoi(message.DOI),
      isbn: sanitizeSingleLineField(message.ISBN?.[0]),
      year: message.issued?.["date-parts"]?.[0]?.[0],
      abstract: stripCrossrefTags(message.abstract),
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
    const response = await fetch(
      `https://api.crossref.org/works/${encodeURIComponent(normalizedDoi)}/transform/application/x-bibtex`,
      {
        headers: {
          Accept: "application/x-bibtex"
        }
      }
    );

    if (!response.ok) {
      return undefined;
    }

    const bibtex = (await response.text()).trim();
    if (!bibtex.startsWith("@")) {
      return undefined;
    }

    return bibtex;
  } catch {
    return undefined;
  }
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
  const title = normalizeTitle(info.Title ?? extracted.title, text);
  const authors = normalizeAuthors(info.Author);
  const doi = normalizeDoi(extractDoi(`${text}\n${info.Subject ?? ""}\n${info.DOI ?? ""}`));
  const referenceEstimate = estimateReferenceCount(text);
  const crossref = await enrichFromCrossref(doi);
  const yearFromText = extractYear(`${info.CreationDate ?? ""}\n${text.slice(0, 4000)}`);

  const finalAuthors = crossref.authors?.length
    ? crossref.authors
    : authors.length
      ? authors
      : extracted.authors;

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

function withPdfUrl(paper: PaperRecord) {
  return {
    ...paper,
    pdfUrl: pathToFileURL(paper.localPath).toString()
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

async function discoveryFeed(topic: string): Promise<DiscoveryItem[]> {
  const normalizedTopic = topic.trim() || "machine learning";
  const recent = await searchOpenAlex(normalizedTopic);
  return recent.slice(0, 12).map((item) => ({
    id: item.id,
    title: item.title,
    authors: item.authors,
    year: item.year,
    topic: normalizedTopic,
    source: "OpenAlex",
    url: item.url
  }));
}

type AIProvider = "openai" | "anthropic" | "gemini" | "xai" | "deepseek";

type AskAIOptions = {
  provider?: AIProvider;
  model?: string;
  apiKey?: string;
};

const DEFAULT_AI_MODELS: Record<AIProvider, string> = {
  openai: "gpt-4o-mini",
  anthropic: "claude-3-5-sonnet-latest",
  gemini: "gemini-2.0-flash",
  xai: "grok-2-latest",
  deepseek: "deepseek-chat"
};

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

async function askOpenAICompatible(
  endpoint: string,
  apiKey: string,
  model: string,
  system: string,
  user: string
): Promise<{ usedModel: string; answer: string }> {
  const response = await fetch(endpoint, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      Authorization: `Bearer ${apiKey}`
    },
    body: JSON.stringify({
      model,
      temperature: 0.2,
      messages: [
        {
          role: "system",
          content: system
        },
        {
          role: "user",
          content: user
        }
      ]
    })
  });

  if (!response.ok) {
    const errorText = await response.text();
    throw new Error(`AI request failed: ${errorText}`);
  }

  const payload = (await response.json()) as {
    choices?: Array<{ message?: { content?: string } }>;
    model?: string;
  };

  return {
    usedModel: payload.model ?? model,
    answer: payload.choices?.[0]?.message?.content ?? "No answer returned."
  };
}

async function askAnthropic(
  apiKey: string,
  model: string,
  system: string,
  user: string
): Promise<{ usedModel: string; answer: string }> {
  const response = await fetch("https://api.anthropic.com/v1/messages", {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      "x-api-key": apiKey,
      "anthropic-version": "2023-06-01"
    },
    body: JSON.stringify({
      model,
      system,
      max_tokens: 1200,
      temperature: 0.2,
      messages: [
        {
          role: "user",
          content: user
        }
      ]
    })
  });

  if (!response.ok) {
    const errorText = await response.text();
    throw new Error(`AI request failed: ${errorText}`);
  }

  const payload = (await response.json()) as {
    content?: Array<{ type?: string; text?: string }>;
    model?: string;
  };

  const answer = (payload.content ?? [])
    .filter((entry) => entry.type === "text")
    .map((entry) => entry.text ?? "")
    .join("\n")
    .trim();

  return {
    usedModel: payload.model ?? model,
    answer: answer || "No answer returned."
  };
}

async function askGemini(
  apiKey: string,
  model: string,
  system: string,
  user: string
): Promise<{ usedModel: string; answer: string }> {
  const endpoint = `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(model)}:generateContent?key=${encodeURIComponent(apiKey)}`;
  const response = await fetch(endpoint, {
    method: "POST",
    headers: {
      "Content-Type": "application/json"
    },
    body: JSON.stringify({
      contents: [
        {
          role: "user",
          parts: [{ text: `${system}\n\n${user}` }]
        }
      ],
      generationConfig: {
        temperature: 0.2
      }
    })
  });

  if (!response.ok) {
    const errorText = await response.text();
    throw new Error(`AI request failed: ${errorText}`);
  }

  const payload = (await response.json()) as {
    candidates?: Array<{
      content?: {
        parts?: Array<{ text?: string }>;
      };
    }>;
    modelVersion?: string;
  };

  const answer = payload.candidates?.[0]?.content?.parts
    ?.map((part) => part.text ?? "")
    .join("\n")
    .trim();

  return {
    usedModel: payload.modelVersion ?? model,
    answer: answer || "No answer returned."
  };
}

async function askAI(paperId: string, question: string, options?: AskAIOptions) {
  const state = await readStore();
  const paper = state.papers.find((record) => record.id === paperId);
  if (!paper) {
    throw new Error("Paper not found.");
  }

  const contextSnippet = (paper.rawText ?? paper.abstract ?? paper.summary ?? "").slice(0, 6000);
  const provider = options?.provider ?? "openai";
  const model = options?.model?.trim() || DEFAULT_AI_MODELS[provider];
  const apiKey = options?.apiKey?.trim();

  if (!apiKey) {
    return {
      usedModel: "local-fallback",
      contextSnippet,
      answer:
        `No API key configured for ${provider}. Add your API key in Settings to enable model answers. Local context loaded from the paper for offline reading support.`
    };
  }

  const { system, user } = buildAIPrompt(paper, contextSnippet, question);

  let providerResult: { usedModel: string; answer: string };

  switch (provider) {
    case "openai":
      providerResult = await askOpenAICompatible(
        "https://api.openai.com/v1/chat/completions",
        apiKey,
        model,
        system,
        user
      );
      break;
    case "xai":
      providerResult = await askOpenAICompatible(
        "https://api.x.ai/v1/chat/completions",
        apiKey,
        model,
        system,
        user
      );
      break;
    case "deepseek":
      providerResult = await askOpenAICompatible(
        "https://api.deepseek.com/chat/completions",
        apiKey,
        model,
        system,
        user
      );
      break;
    case "anthropic":
      providerResult = await askAnthropic(apiKey, model, system, user);
      break;
    case "gemini":
      providerResult = await askGemini(apiKey, model, system, user);
      break;
    default:
      throw new Error(`Unsupported AI provider: ${provider}`);
  }

  return {
    usedModel: providerResult.usedModel,
    contextSnippet,
    answer: providerResult.answer
  };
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
    if (await pathExists(existing.localPath)) {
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

async function updatePaper(paperId: string, patch: PaperPatch) {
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
  const nextAbstract = hasField("abstract") ? normalizeMultiline(patch.abstract) : current.abstract;

  const next: PaperRecord = {
    ...current,
    title: hasField("title") ? normalizeText(patch.title) || current.title : current.title,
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
        : current.summary
  };

  state.papers[index] = next;
  await writeStore(state);
  return withPdfUrl(next);
}

async function deletePaper(paperId: string): Promise<void> {
  const state = await readStore();
  const paper = state.papers.find((record) => record.id === paperId);
  if (!paper) {
    return;
  }

  state.papers = state.papers.filter((record) => record.id !== paperId);
  if (state.highlights[paperId]) {
    delete state.highlights[paperId];
  }

  await writeStore(state);
  await fs.rm(paper.localPath, { force: true });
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

async function addHighlight(paperId: string, highlight: SavedHighlight) {
  const state = await readStore();
  const current = state.highlights[paperId] ?? [];
  const next = [highlight, ...current];

  state.highlights = {
    ...state.highlights,
    [paperId]: next
  };

  await writeStore(state);

  return next;
}

async function deleteHighlight(paperId: string, highlightId: string) {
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
          label: "Reader",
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
          label: "Discovery",
          accelerator: "CmdOrCtrl+4",
          click: () => {
            mainWindow?.webContents.send("menu:navigate", "discovery");
          }
        },
        {
          label: "AI Assistant",
          accelerator: "CmdOrCtrl+5",
          click: () => {
            mainWindow?.webContents.send("menu:navigate", "ai");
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
    minWidth: 1200,
    minHeight: 700,
    title: "ResearchHub",
    webPreferences: {
      preload: path.join(__dirname, "preload.js"),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: false
    }
  });

  if (isDev) {
    void mainWindow.loadURL("http://localhost:5173");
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

  void autoUpdater.checkForUpdatesAndNotify();
}

app.whenReady().then(() => {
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
  ipcMain.handle("research:list-highlights", (_event, paperId: string) => listHighlights(paperId));
  ipcMain.handle("research:add-highlight", (_event, paperId: string, highlight: SavedHighlight) =>
    addHighlight(paperId, highlight)
  );
  ipcMain.handle("research:delete-highlight", (_event, paperId: string, highlightId: string) =>
    deleteHighlight(paperId, highlightId)
  );
  ipcMain.handle("research:search-scholarly", (_event, query: string) => searchScholarly(query));
  ipcMain.handle("research:discovery-feed", (_event, topic: string) => discoveryFeed(topic));
  ipcMain.handle("research:ask-ai", (_event, paperId: string, question: string, options?: AskAIOptions) =>
    askAI(paperId, question, options)
  );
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
  ipcMain.handle("research:get-update-status", () => updateStatus);
  ipcMain.handle("research:open-external", (_event, url: string) => shell.openExternal(url));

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
  ipcMain.handle("research:update-paper-progress", (_event, paperId: string, progress: {
    views?: number;
    timeSpentSeconds?: number;
    readingProgress?: number;
    lastOpenedAt?: string;
  }) => updatePaperProgress(paperId, progress));

  createApplicationMenu();
  createMainWindow();
  setupAutoUpdater();

  app.on("activate", () => {
    if (BrowserWindow.getAllWindows().length === 0) {
      createMainWindow();
    }
  });
});

app.on("window-all-closed", () => {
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
