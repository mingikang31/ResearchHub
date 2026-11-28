import Database from "better-sqlite3";
import path from "node:path";
import fs from "node:fs/promises";
import { app } from "electron";

// Database schema version for migrations
const CURRENT_SCHEMA_VERSION = 1;

export type DbPaper = {
  id: string;
  sourcePath: string;
  localPath: string;
  pdfUrl?: string;
  sourceType?: string;
  externalUrl?: string;
  externalPdfUrl?: string;
  title: string;
  authors: string; // JSON array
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

export type DbCategory = {
  id: string;
  name: string;
  color: string;
  createdAt: string;
};

export type DbHighlight = {
  id: string;
  paperId: string;
  content: string; // JSON
  position: string; // JSON
  comment?: string; // JSON
  createdAt: string;
};

export type DbProject = {
  id: string;
  name: string;
  description?: string;
  color: string;
  paperIds: string; // JSON array
  noteLinks: string; // JSON array
  tasks: string; // JSON array
  createdAt: string;
  updatedAt: string;
};

export type DbSavedSearch = {
  id: string;
  name: string;
  query: string;
  mode: string;
  alertCount: number;
  lastRunAt?: string;
  lastResultIds: string; // JSON array
  createdAt: string;
};

export type DbWatchFolder = {
  id: string;
  folderPath: string;
  active: number; // SQLite boolean (0/1)
  importedCount: number;
  lastImportedAt?: string;
  createdAt: string;
};

export type DbMetadata = {
  key: string;
  value: string;
};

let db: Database.Database | null = null;

export function getDatabasePath(): string {
  const userDataPath = app.getPath("userData");
  return path.join(userDataPath, "researchhub.db");
}

export function initializeDatabase(): Database.Database {
  if (db) {
    return db;
  }

  const dbPath = getDatabasePath();
  console.log(`[Database] Initializing SQLite database at: ${dbPath}`);

  db = new Database(dbPath);

  // Enable WAL mode for better concurrency
  db.pragma("journal_mode = WAL");
  db.pragma("foreign_keys = ON");
  db.pragma("synchronous = NORMAL");

  createSchema(db);
  checkAndRunMigrations(db);

  console.log("[Database] Database initialized successfully");
  return db;
}

function createSchema(database: Database.Database): void {
  // Metadata table for versioning
  database.exec(`
    CREATE TABLE IF NOT EXISTS metadata (
      key TEXT PRIMARY KEY,
      value TEXT NOT NULL
    );
  `);

  // Papers table with full-text search
  database.exec(`
    CREATE TABLE IF NOT EXISTS papers (
      id TEXT PRIMARY KEY,
      sourcePath TEXT NOT NULL,
      localPath TEXT NOT NULL,
      pdfUrl TEXT,
      sourceType TEXT,
      externalUrl TEXT,
      externalPdfUrl TEXT,
      title TEXT NOT NULL,
      authors TEXT NOT NULL,
      link TEXT,
      doi TEXT,
      isbn TEXT,
      year INTEGER,
      abstract TEXT,
      publisher TEXT,
      catalogue TEXT,
      issue TEXT,
      pages TEXT,
      series TEXT,
      citationBibtex TEXT,
      summary TEXT,
      rawText TEXT,
      referenceEstimate INTEGER DEFAULT 0,
      importedAt TEXT NOT NULL,
      categoryId TEXT NOT NULL,
      views INTEGER DEFAULT 0,
      timeSpentSeconds INTEGER DEFAULT 0,
      lastOpenedAt TEXT,
      readingProgress REAL DEFAULT 0,
      FOREIGN KEY (categoryId) REFERENCES categories(id) ON DELETE CASCADE
    );

    CREATE INDEX IF NOT EXISTS idx_papers_categoryId ON papers(categoryId);
    CREATE INDEX IF NOT EXISTS idx_papers_doi ON papers(doi);
    CREATE INDEX IF NOT EXISTS idx_papers_year ON papers(year);
    CREATE INDEX IF NOT EXISTS idx_papers_importedAt ON papers(importedAt);
  `);

  // Full-text search virtual table
  database.exec(`
    CREATE VIRTUAL TABLE IF NOT EXISTS papers_fts USING fts5(
      title,
      authors,
      abstract,
      rawText,
      content='papers',
      content_rowid='rowid'
    );

    -- Triggers to keep FTS in sync
    CREATE TRIGGER IF NOT EXISTS papers_fts_insert AFTER INSERT ON papers BEGIN
      INSERT INTO papers_fts(rowid, title, authors, abstract, rawText)
      VALUES (new.rowid, new.title, new.authors, new.abstract, new.rawText);
    END;

    CREATE TRIGGER IF NOT EXISTS papers_fts_delete AFTER DELETE ON papers BEGIN
      DELETE FROM papers_fts WHERE rowid = old.rowid;
    END;

    CREATE TRIGGER IF NOT EXISTS papers_fts_update AFTER UPDATE ON papers BEGIN
      DELETE FROM papers_fts WHERE rowid = old.rowid;
      INSERT INTO papers_fts(rowid, title, authors, abstract, rawText)
      VALUES (new.rowid, new.title, new.authors, new.abstract, new.rawText);
    END;
  `);

  // Categories table
  database.exec(`
    CREATE TABLE IF NOT EXISTS categories (
      id TEXT PRIMARY KEY,
      name TEXT NOT NULL,
      color TEXT NOT NULL,
      createdAt TEXT NOT NULL
    );

    CREATE UNIQUE INDEX IF NOT EXISTS idx_categories_name ON categories(name);
  `);

  // Highlights table
  database.exec(`
    CREATE TABLE IF NOT EXISTS highlights (
      id TEXT PRIMARY KEY,
      paperId TEXT NOT NULL,
      content TEXT NOT NULL,
      position TEXT NOT NULL,
      comment TEXT,
      createdAt TEXT NOT NULL,
      FOREIGN KEY (paperId) REFERENCES papers(id) ON DELETE CASCADE
    );

    CREATE INDEX IF NOT EXISTS idx_highlights_paperId ON highlights(paperId);
  `);

  // Projects table
  database.exec(`
    CREATE TABLE IF NOT EXISTS projects (
      id TEXT PRIMARY KEY,
      name TEXT NOT NULL,
      description TEXT,
      color TEXT NOT NULL,
      paperIds TEXT NOT NULL,
      noteLinks TEXT NOT NULL,
      tasks TEXT NOT NULL,
      createdAt TEXT NOT NULL,
      updatedAt TEXT NOT NULL
    );
  `);

  // Saved searches table
  database.exec(`
    CREATE TABLE IF NOT EXISTS saved_searches (
      id TEXT PRIMARY KEY,
      name TEXT NOT NULL,
      query TEXT NOT NULL,
      mode TEXT NOT NULL,
      alertCount INTEGER DEFAULT 0,
      lastRunAt TEXT,
      lastResultIds TEXT NOT NULL,
      createdAt TEXT NOT NULL
    );
  `);

  // Watch folders table
  database.exec(`
    CREATE TABLE IF NOT EXISTS watch_folders (
      id TEXT PRIMARY KEY,
      folderPath TEXT NOT NULL UNIQUE,
      active INTEGER DEFAULT 1,
      importedCount INTEGER DEFAULT 0,
      lastImportedAt TEXT,
      createdAt TEXT NOT NULL
    );
  `);

  // Set initial schema version
  const versionCheck = database.prepare("SELECT value FROM metadata WHERE key = 'schema_version'").get() as DbMetadata | undefined;
  if (!versionCheck) {
    database.prepare("INSERT INTO metadata (key, value) VALUES ('schema_version', ?)").run(CURRENT_SCHEMA_VERSION.toString());
  }
}

function checkAndRunMigrations(database: Database.Database): void {
  const versionRow = database.prepare("SELECT value FROM metadata WHERE key = 'schema_version'").get() as DbMetadata | undefined;
  const currentVersion = versionRow ? parseInt(versionRow.value, 10) : 0;

  if (currentVersion < CURRENT_SCHEMA_VERSION) {
    console.log(`[Database] Running migrations from version ${currentVersion} to ${CURRENT_SCHEMA_VERSION}`);
    // Add migration logic here as schema evolves
    database.prepare("UPDATE metadata SET value = ? WHERE key = 'schema_version'").run(CURRENT_SCHEMA_VERSION.toString());
  }
}

// Migration function to import from JSON
export async function migrateFromJson(jsonPath: string): Promise<void> {
  if (!db) {
    throw new Error("Database not initialized");
  }

  console.log(`[Database] Migrating data from JSON: ${jsonPath}`);

  try {
    const jsonData = await fs.readFile(jsonPath, "utf-8");
    const data = JSON.parse(jsonData) as {
      papers?: any[];
      categories?: any[];
      highlights?: Record<string, any[]>;
      projects?: any[];
      savedSearches?: any[];
      watchFolders?: any[];
    };

    const transaction = db.transaction(() => {
      // Clear existing data
      db!.prepare("DELETE FROM watch_folders").run();
      db!.prepare("DELETE FROM saved_searches").run();
      db!.prepare("DELETE FROM projects").run();
      db!.prepare("DELETE FROM highlights").run();
      db!.prepare("DELETE FROM papers").run();
      db!.prepare("DELETE FROM categories").run();

      // Import categories
      if (data.categories) {
        const insertCategory = db!.prepare(`
          INSERT INTO categories (id, name, color, createdAt)
          VALUES (?, ?, ?, ?)
        `);

        for (const category of data.categories) {
          insertCategory.run(
            category.id,
            category.name,
            category.color,
            category.createdAt
          );
        }
        console.log(`[Database] Migrated ${data.categories.length} categories`);
      }

      // Import papers
      if (data.papers) {
        const insertPaper = db!.prepare(`
          INSERT INTO papers (
            id, sourcePath, localPath, pdfUrl, sourceType, externalUrl, externalPdfUrl,
            title, authors, link, doi, isbn, year, abstract, publisher, catalogue,
            issue, pages, series, citationBibtex, summary, rawText, referenceEstimate,
            importedAt, categoryId, views, timeSpentSeconds, lastOpenedAt, readingProgress
          ) VALUES (
            ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?,
            ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?
          )
        `);

        for (const paper of data.papers) {
          insertPaper.run(
            paper.id,
            paper.sourcePath,
            paper.localPath,
            paper.pdfUrl || null,
            paper.sourceType || null,
            paper.externalUrl || null,
            paper.externalPdfUrl || null,
            paper.title,
            JSON.stringify(paper.authors || []),
            paper.link || null,
            paper.doi || null,
            paper.isbn || null,
            paper.year || null,
            paper.abstract || null,
            paper.publisher || null,
            paper.catalogue || null,
            paper.issue || null,
            paper.pages || null,
            paper.series || null,
            paper.citationBibtex || null,
            paper.summary || null,
            paper.rawText || null,
            paper.referenceEstimate || 0,
            paper.importedAt,
            paper.categoryId,
            paper.views || 0,
            paper.timeSpentSeconds || 0,
            paper.lastOpenedAt || null,
            paper.readingProgress || 0
          );
        }
        console.log(`[Database] Migrated ${data.papers.length} papers`);
      }

      // Import highlights
      if (data.highlights) {
        const insertHighlight = db!.prepare(`
          INSERT INTO highlights (id, paperId, content, position, comment, createdAt)
          VALUES (?, ?, ?, ?, ?, ?)
        `);

        let highlightCount = 0;
        for (const [paperId, highlights] of Object.entries(data.highlights)) {
          for (const highlight of highlights) {
            insertHighlight.run(
              highlight.id,
              paperId,
              JSON.stringify(highlight.content),
              JSON.stringify(highlight.position),
              highlight.comment ? JSON.stringify(highlight.comment) : null,
              highlight.createdAt
            );
            highlightCount++;
          }
        }
        console.log(`[Database] Migrated ${highlightCount} highlights`);
      }

      // Import projects
      if (data.projects) {
        const insertProject = db!.prepare(`
          INSERT INTO projects (id, name, description, color, paperIds, noteLinks, tasks, createdAt, updatedAt)
          VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
        `);

        for (const project of data.projects) {
          insertProject.run(
            project.id,
            project.name,
            project.description || null,
            project.color,
            JSON.stringify(project.paperIds || []),
            JSON.stringify(project.noteLinks || []),
            JSON.stringify(project.tasks || []),
            project.createdAt,
            project.updatedAt
          );
        }
        console.log(`[Database] Migrated ${data.projects.length} projects`);
      }

      // Import saved searches
      if (data.savedSearches) {
        const insertSearch = db!.prepare(`
          INSERT INTO saved_searches (id, name, query, mode, alertCount, lastRunAt, lastResultIds, createdAt)
          VALUES (?, ?, ?, ?, ?, ?, ?, ?)
        `);

        for (const search of data.savedSearches) {
          insertSearch.run(
            search.id,
            search.name,
            search.query,
            search.mode,
            search.alertCount || 0,
            search.lastRunAt || null,
            JSON.stringify(search.lastResultIds || []),
            search.createdAt
          );
        }
        console.log(`[Database] Migrated ${data.savedSearches.length} saved searches`);
      }

      // Import watch folders
      if (data.watchFolders) {
        const insertWatchFolder = db!.prepare(`
          INSERT INTO watch_folders (id, folderPath, active, importedCount, lastImportedAt, createdAt)
          VALUES (?, ?, ?, ?, ?, ?)
        `);

        for (const folder of data.watchFolders) {
          insertWatchFolder.run(
            folder.id,
            folder.folderPath,
            folder.active ? 1 : 0,
            folder.importedCount || 0,
            folder.lastImportedAt || null,
            folder.createdAt
          );
        }
        console.log(`[Database] Migrated ${data.watchFolders.length} watch folders`);
      }
    });

    transaction();
    console.log("[Database] Migration from JSON completed successfully");

    // Backup the JSON file
    const backupPath = `${jsonPath}.backup-${Date.now()}`;
    await fs.copyFile(jsonPath, backupPath);
    console.log(`[Database] JSON backup created at: ${backupPath}`);
  } catch (error) {
    console.error("[Database] Migration failed:", error);
    throw error;
  }
}

// Full-text search function
export function searchPapers(query: string, limit = 50): DbPaper[] {
  if (!db) {
    throw new Error("Database not initialized");
  }

  const stmt = db.prepare(`
    SELECT p.* FROM papers p
    INNER JOIN papers_fts ON papers_fts.rowid = p.rowid
    WHERE papers_fts MATCH ?
    ORDER BY rank
    LIMIT ?
  `);

  const results = stmt.all(query, limit) as DbPaper[];
  return results.map(deserializePaper);
}

function deserializePaper(row: DbPaper): DbPaper {
  return {
    ...row,
    authors: row.authors as any // Will be parsed as JSON in the main process
  };
}

export function closeDatabase(): void {
  if (db) {
    db.close();
    db = null;
    console.log("[Database] Database connection closed");
  }
}

export function getDatabase(): Database.Database {
  if (!db) {
    throw new Error("Database not initialized. Call initializeDatabase() first.");
  }
  return db;
}
