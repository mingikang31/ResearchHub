# ResearchHub (macOS desktop app)

ResearchHub is a local-first desktop application for organizing research papers, extracting metadata from PDFs, annotating highlights, and exploring scholarly content. Built with Electron, React, and TypeScript for a native macOS experience.

## Core Features

### 📥 **Advanced Paper Import System**

ResearchHub supports multiple import methods and sources:

#### **Direct PDF Import**
- Drag-and-drop from Finder
- Browse Files picker
- Automatic metadata extraction (title, authors, DOI, references)

#### **Import from Academic Databases**
The app can fetch papers directly from these sources using identifiers or URLs:

- **arXiv** - Preprint server for physics, CS, math, etc.
  - Format: `2301.12345`, `https://arxiv.org/abs/2301.12345`
  - Fetches metadata from arXiv API and page scraping
  - Downloads PDF automatically
  - Includes DOI linking when available

- **PubMed (NCBI)** - Biomedical literature database
  - Format: `12345678`, `PMID:12345678`, `https://pubmed.ncbi.nlm.nih.gov/12345678/`
  - Fetches comprehensive metadata from E-utilities API
  - Includes abstract, MeSH terms, journal information
  - Attempts PDF download from PubMed Central (PMC) when available

- **PubMed Central (PMC)** - Free full-text archive
  - Format: `PMC1234567`, `https://www.ncbi.nlm.nih.gov/pmc/articles/PMC1234567/`
  - Direct PDF download when available
  - Converts PMC ID to PMID for metadata fetching

- **bioRxiv** - Biology preprint server
  - Format: `10.1101/2023.01.01.123456`, `https://www.biorxiv.org/content/10.1101/2023.01.01.123456`
  - Uses bioRxiv API for metadata
  - Downloads full PDF
  - Tracks preprint categories

- **medRxiv** - Medical/health sciences preprint server
  - Format: `10.1101/2023.01.01.123456`, `https://www.medrxiv.org/content/10.1101/2023.01.01.123456`
  - Same API as bioRxiv for consistency
  - Clinical and health sciences focus

- **DOI (Digital Object Identifier)** - Universal paper identifier
  - Format: `10.1234/example`, `https://doi.org/10.1234/example`
  - Fetches metadata from Crossref API
  - Attempts to find and download PDF when available
  - Works as fallback for most published papers

- **Direct PDF URLs** - Any publicly accessible PDF
  - Downloads and processes the file
  - Attempts metadata extraction from PDF content

#### **Batch Import**
- Import multiple papers at once from a list of identifiers
- Progress tracking for each import
- Detailed success/failure reporting
- Continues processing even if some imports fail

#### **Download Reliability Features**
- **Automatic retry logic** with exponential backoff (up to 3 attempts)
- **Timeout protection** (60 seconds per attempt)
- **PDF validation** to ensure downloads are valid
- **Detailed error messages** for troubleshooting
- **Professional User-Agent** header for API compliance

### 📚 **Library Management**

- **Category System** with color coding
  - Create, rename, delete categories
  - Drag-and-drop papers between categories
  - Filter by category
  - Default "Uncategorized" category

- **Reading Progress Tracking**
  - View count per paper
  - Time spent reading (auto-tracked)
  - Scroll position/page progress
  - Progress indicators on paper cards
  - Analytics dashboard

- **Paper Cards** display:
  - Title and authors
  - Publication year
  - Category color bar
  - Reading statistics
  - Progress bar

### 📖 **PDF Reading & Annotation**

- Built-in PDF reader with zoom controls
- Text and area highlighting
- Annotation comments per highlight
- Persistent storage of all highlights
- Page navigation and search

### 🤖 **AI Research Assistant**

- Q&A against paper content (requires API key)
- Multiple AI provider support:
  - OpenAI (GPT-4, GPT-4o, GPT-5.4)
  - Anthropic Claude (Sonnet 4, Opus 4, Haiku)
  - Google Gemini (2.5 Flash, 2.5 Pro)
  - xAI Grok (Grok 4)
  - DeepSeek
- Context-aware responses from paper text
- Multi-paper comparison queries
- Configurable models per provider

### 🔍 **Search & Discovery**

- **Library Search** - Full-text and semantic search across your papers
- **Scholarly Search** - OpenAlex + Crossref integration for finding new papers
- **Discovery Feed** - Topic-based recent works from OpenAlex
- **Duplicate Detection** - Automatic identification and merging
- **Citation Export** - BibTeX and RIS formats

### 📝 **Note-Taking System**

- Markdown-based notebooks
- Folder organization
- Wiki-style linking between notes and papers
- Backlink tracking
- Full CRUD operations (create, read, update, delete)

### 🔬 **Advanced Features**

- **Projects** - Group papers and notes by research project
  - Task management per project
  - Deadline tracking
  - Progress visualization

- **Citation Graphs** - Visualize paper relationships
- **Saved Searches** - Bookmark and monitor search queries
- **Watch Folders** - Auto-import PDFs from specified directories
- **Backup/Restore** - Optional encrypted backups

### ⚙️ **System Integration**

- Native macOS application menus
- Keyboard shortcuts throughout
- Auto-updater for production builds
- Offline-first architecture (no internet required for core features)

## Tech Stack

### Core Technologies
- **Electron 30** - Desktop application framework
- **React 19** - UI library
- **TypeScript 6** - Type-safe development
- **Vite 8** - Fast build tooling
- **Node.js** - Backend runtime

### Key Libraries
- **pdf-parse** - PDF text and metadata extraction
- **pdfjs-dist** - PDF rendering (Mozilla's PDF.js)
- **react-pdf** - React PDF viewer components
- **react-markdown** - Markdown rendering for notes
- **rehype-katex** & **remark-math** - LaTeX math equation support
- **electron-updater** - Auto-update functionality

### Data Storage
- **JSON file persistence** in Electron user data directory
  - Papers metadata: `researchhub-data.json`
  - PDF files: `papers/` subfolder
  - Notebooks: `notebooks/` subfolder
  - Categories, highlights, projects stored in main JSON

### API Integrations
- **arXiv API** - Preprint metadata and PDFs
- **PubMed E-utilities** - Biomedical literature metadata
- **PubMed Central** - Free full-text access
- **bioRxiv/medRxiv API** - Preprint servers
- **Crossref API** - DOI resolution and metadata
- **OpenAlex** - Scholarly search and discovery
- **Multiple AI providers** - OpenAI, Anthropic, Google, xAI, DeepSeek

## Architecture & Code Organization

### Project Structure

```
ResearchHub/
├── electron/               # Electron main process code
│   ├── main.ts            # Core backend logic, IPC handlers, paper import
│   ├── knowledge.ts       # Search, deduplication, graph algorithms
│   ├── preload.ts         # IPC bridge between main and renderer
│   └── tsconfig.json      # TypeScript config for Electron
├── src/                   # React frontend code
│   ├── App.tsx            # Main application component
│   ├── types.ts           # TypeScript type definitions
│   ├── styles.css         # Global styles
│   ├── components/        # Reusable UI components
│   │   ├── PaperCard.tsx
│   │   ├── PDFViewer.tsx
│   │   ├── Sidebar.tsx
│   │   └── icons.tsx
│   ├── views/             # Main view components
│   │   ├── LibraryView.tsx      # Paper library grid/list
│   │   ├── NotebooksView.tsx    # Note-taking interface
│   │   ├── AIView.tsx           # AI chat interface
│   │   ├── SearchView.tsx       # Scholarly search
│   │   ├── DiscoveryView.tsx    # Discovery feed
│   │   ├── ExplorerView.tsx     # Advanced exploration
│   │   └── KnowledgeSearchView.tsx
│   └── modals/            # Modal dialogs
│       ├── PaperModal.tsx
│       ├── CategoryModal.tsx
│       └── AISettingsModal.tsx
├── data/                  # Runtime data storage (user data directory in production)
├── dist/                  # Built React app
├── dist-electron/         # Built Electron code
└── release/               # Production builds (DMG, ZIP)
```

### Key Files Explained

#### `electron/main.ts` (Core Backend - ~4400 lines)
The heart of the application containing:

**Paper Import Functions:**
- `importPdf()` - Process local PDF files
- `importIdentifier()` - Import from DOI, arXiv, PubMed, etc.
- `normalizeImportIdentifier()` - Parse and classify identifiers
- `fetchArxivMetadata()` - arXiv API integration
- `fetchPubMedMetadata()` - PubMed E-utilities integration
- `fetchPMCMetadata()` - PubMed Central integration
- `fetchBioRxivMetadata()` - bioRxiv API integration
- `fetchMedRxivMetadata()` - medRxiv API integration
- `downloadPdfToTemp()` - Robust PDF downloading with retry logic
- `createMetadataOnlyPaper()` - Create paper entry without PDF

**Metadata Enhancement:**
- `enrichFromCrossref()` - Fetch metadata from Crossref API
- `extractPdfMetadata()` - Parse PDF for title, authors, DOI
- `extractDoi()` - Extract DOI from text
- `buildBibtexCitation()` - Generate BibTeX citations
- `fetchBibtexFromDoi()` - Fetch official BibTeX from DOI.org

**Category & Organization:**
- `listCategories()`, `createCategory()`, `updateCategory()`, `deleteCategory()`
- `movePaperToCategory()` - Assign papers to categories

**Highlights & Annotations:**
- `listHighlights()`, `addHighlight()`, `deleteHighlight()`

**AI Integration:**
- `askAI()` - Single paper Q&A
- `askAIMulti()` - Multi-paper comparison
- `askOpenAICompatible()` - OpenAI API calls
- `askAnthropic()` - Anthropic Claude API calls
- `askGemini()` - Google Gemini API calls

**Search & Discovery:**
- `searchScholarly()` - Query OpenAlex and Crossref
- `discoveryFeed()` - Topic-based paper recommendations
- `searchLibrary()` - Full-text and semantic search in local library

**Data Management:**
- `readStore()`, `writeStore()` - JSON file persistence
- `listPapers()`, `updatePaper()`, `deletePaper()`
- `createBackup()`, `restoreBackup()` - Encrypted backup system

**IPC Handlers:** ~60+ handlers registered with `ipcMain.handle()`

#### `electron/knowledge.ts` (Advanced Features - ~900 lines)
- `buildLibrarySearchResults()` - Full-text search implementation
- `buildDuplicateGroups()` - Duplicate detection algorithm
- `buildCitationGraph()` - Citation relationship mapping
- `buildNoteLinkGraph()` - Note linking and backlinks
- `buildRisCitation()` - RIS format export

#### `src/App.tsx` (Main UI Component - ~2000+ lines)
- View routing (Library, Notebooks, AI, Search, Discovery, Explorer)
- Paper selection and PDF loading
- Category management UI
- Modal management
- Global state management (papers, categories, selected items)

#### `src/types.ts` (Type Definitions - ~320 lines)
Complete TypeScript interfaces for:
- `PaperRecord` - Paper metadata structure
- `Category` - Category definition
- `SavedHighlight` - Highlight/annotation structure
- `ProjectRecord` - Research project structure
- `ScholarlyResult` - External search results
- `AIAnswer` - AI response format
- `window.researchAPI` - Complete IPC API surface

### IPC Communication Pattern

The app uses Electron's IPC (Inter-Process Communication) for frontend-backend communication:

```typescript
// Frontend (React) calls backend via preload bridge
const paper = await window.researchAPI.importIdentifier("10.1234/example");

// Preload (electron/preload.ts) bridges the call
importIdentifier: (input: string) => ipcRenderer.invoke("research:import-identifier", input)

// Main process (electron/main.ts) handles the request
ipcMain.handle("research:import-identifier", async (_event, input: string) => {
  const imported = await importIdentifier(input);
  mainWindow?.webContents.send("papers-updated"); // Notify frontend
  return imported;
});
```

### Data Flow

1. **Import Request** → User provides identifier/PDF
2. **Identifier Recognition** → Parse and classify input type
3. **Metadata Fetching** → Query appropriate API (arXiv, PubMed, etc.)
4. **PDF Download** → Fetch PDF if available (with retry logic)
5. **PDF Processing** → Extract text and metadata using pdf-parse
6. **Metadata Merging** → Combine API metadata with PDF-extracted data
7. **Storage** → Save to JSON store and copy PDF to papers folder
8. **UI Update** → Notify frontend, refresh paper list

### Error Handling Strategy

- All async operations wrapped in try-catch
- Graceful fallbacks (e.g., metadata-only papers when PDF fails)
- User-friendly error messages
- Retry logic for network operations
- Validation of downloaded PDFs
- Logging to console for debugging

## Development

### Run locally

```bash
npm install
npm run dev
```

This starts:
1. Vite dev server on port 5173 (React frontend)
2. Electron app with hot reload

### Production build

```bash
npm run build
npm start
```

Builds both renderer and main process, then starts the app.

### Build Electron TypeScript only

```bash
npm run build:electron
```

Compiles `electron/` TypeScript files to `dist-electron/`.

## API Reference

### Frontend API (window.researchAPI)

Complete IPC API available in React components:

#### Paper Management
```typescript
// List all papers
listPapers(): Promise<PaperRecord[]>

// Get PDF binary data for rendering
getPaperPdfData(paperId: string): Promise<Uint8Array | null>

// Import from local PDF file
importPdf(sourcePath: string): Promise<PaperRecord>

// Import from DOI, arXiv, PubMed, bioRxiv, medRxiv, PMC, or URL
importIdentifier(input: string): Promise<PaperRecord>

// Batch import multiple identifiers (NEW)
batchImportIdentifiers(inputs: string[]): Promise<Array<{
  success: boolean;
  identifier: string;
  paper?: PaperRecord;
  error?: string;
}>>

// Update paper metadata
updatePaper(paperId: string, patch: PaperPatch): Promise<PaperRecord>

// Delete paper and its PDF
deletePaper(paperId: string): Promise<void>

// Open native file picker for PDFs
pickPdfs(): Promise<string[]>

// Update reading progress tracking
updatePaperProgress(paperId: string, progress: {
  views?: number;
  timeSpentSeconds?: number;
  readingProgress?: number;
  lastOpenedAt?: string;
}): Promise<PaperRecord | null>
```

#### Categories
```typescript
listCategories(): Promise<Category[]>
createCategory(name: string, color: string): Promise<Category[]>
updateCategory(categoryId: string, name: string, color: string): Promise<Category[]>
deleteCategory(categoryId: string): Promise<Category[]>
movePaperToCategory(paperId: string, categoryId: string): Promise<PaperRecord>
```

#### Highlights & Annotations
```typescript
listHighlights(paperId: string): Promise<SavedHighlight[]>
addHighlight(paperId: string, highlight: SavedHighlight): Promise<SavedHighlight[]>
deleteHighlight(paperId: string, highlightId: string): Promise<SavedHighlight[]>
```

#### Search & Discovery
```typescript
// Search external scholarly databases
searchScholarly(query: string): Promise<ScholarlyResult[]>

// Get topic-based discovery feed
discoveryFeed(topic: string): Promise<DiscoveryItem[]>

// Search local library (full-text or semantic)
searchLibrary(query: string, mode?: "fulltext" | "semantic"): Promise<LibrarySearchResult[]>

// Find potential duplicates
listDuplicateGroups(): Promise<DuplicateGroup[]>

// Merge duplicate papers
mergeDuplicateGroup(canonicalPaperId: string, duplicatePaperIds: string[], patch?: PaperPatch): Promise<PaperRecord>
```

#### AI Assistant
```typescript
// Ask question about a single paper
askAI(paperId: string, question: string, options?: AskAIOptions): Promise<AIAnswer>

// Ask question across multiple papers
askAIMulti(paperIds: string[], question: string, options?: AskAIOptions): Promise<AIAnswer>

// AI providers: "openai", "anthropic", "gemini", "xai", "deepseek"
type AskAIOptions = {
  provider?: AIProvider;
  model?: string;
  apiKey?: string;
}
```

#### Citations & Export
```typescript
// Get citation relationships
getCitationGraph(paperId: string): Promise<CitationGraph>

// Export citations to string
exportCitations(paperIds: string[], format: "bibtex" | "ris"): Promise<string>

// Save citations to file (opens save dialog)
saveCitationsToFile(paperIds: string[], format: "bibtex" | "ris"): Promise<string | null>

// Copy text to clipboard
copyText(text: string): Promise<void>
```

#### Projects
```typescript
listProjects(): Promise<ProjectRecord[]>
createProject(name: string, description?: string): Promise<ProjectRecord[]>
updateProject(projectId: string, patch: Partial<ProjectRecord>): Promise<ProjectRecord[]>
deleteProject(projectId: string): Promise<ProjectRecord[]>
addPaperToProject(projectId: string, paperId: string): Promise<ProjectRecord[]>
removePaperFromProject(projectId: string, paperId: string): Promise<ProjectRecord[]>
createProjectTask(projectId: string, title: string, linkedPaperIds?: string[], dueAt?: string): Promise<ProjectRecord[]>
updateProjectTask(projectId: string, taskId: string, patch: Partial<ProjectTask>): Promise<ProjectRecord[]>
deleteProjectTask(projectId: string, taskId: string): Promise<ProjectRecord[]>
```

#### Notebooks
```typescript
listNoteFolders(): Promise<string[]>
createNoteFolder(name: string): Promise<string[]>
renameNoteFolder(oldName: string, newName: string): Promise<string[]>
deleteNoteFolder(name: string): Promise<string[]>
listNoteFiles(folder: string): Promise<string[]>
createNoteFile(folder: string, title: string): Promise<string[]>
renameNoteFile(folder: string, oldName: string, newName: string): Promise<string[]>
deleteNoteFile(folder: string, fileName: string): Promise<string[]>
getNoteContent(folder: string, fileName: string): Promise<string>
saveNoteContent(folder: string, fileName: string, content: string): Promise<void>
getNoteLinkGraph(folder: string, fileName: string): Promise<NoteLinkGraph>
```

#### Backup & System
```typescript
createBackup(passphrase?: string): Promise<string | null>
restoreBackup(passphrase?: string): Promise<boolean>
getUpdateStatus(): Promise<string>
openExternal(url: string): Promise<void>
onMenuEvent(channel: string, callback: (...args: unknown[]) => void): () => void
```

### Event Listeners

The main process can send events to the renderer:

```typescript
// Paper list was updated
mainWindow.webContents.send("papers-updated")

// Batch import progress update
mainWindow.webContents.send("batch-import-progress", {
  total: number,
  completed: number,
  currentIdentifier: string,
  success: boolean,
  error?: string
})

// Batch import completed
mainWindow.webContents.send("batch-import-complete", results)
```

## Deployment

### Signed macOS bundle + auto-update

Create packaged macOS binaries:

```bash
npm run dist
```

For App Store target (MAS):

```bash
npm run dist:mas
```

GitHub Actions workflow: `.github/workflows/release-macos.yml`

Required repository secrets for signing and notarization:

- `CSC_LINK`
- `CSC_KEY_PASSWORD`
- `APPLE_ID`
- `APPLE_APP_SPECIFIC_PASSWORD`
- `APPLE_TEAM_ID`

Also update `build.publish.owner` and `build.publish.repo` in `package.json` to your GitHub release repository.

## Troubleshooting

### Common Issues

#### "Cannot read properties of null (reading 'sendWithPromise')" Error
This error indicates the Electron IPC bridge isn't properly initialized. Usually caused by:
- Preload script not loading correctly
- Renderer process trying to use API before it's ready
- Stale build files

**Fix:**
```bash
# Clean and rebuild
rm -rf dist dist-electron
npm run build:electron
npm run dev
```

#### PDF Import Fails
- **Check PDF file**: Ensure it's a valid PDF (starts with `%PDF`)
- **Network issues**: For URL imports, check your internet connection
- **Timeout**: Large files may exceed 60s timeout - try again
- **Protected PDFs**: Some PDFs are behind paywalls or access restrictions

#### Missing Metadata
- Some PDFs don't contain embedded metadata
- Use DOI/PubMed import for better metadata
- Manually edit paper details via Edit button

#### AI Features Not Working
- Ensure you have a valid API key configured
- Check API key has sufficient credits/quota
- Verify network connectivity
- Try different AI provider if one is down

### Data Storage Locations

Data is stored in the Electron user data directory:

**macOS:** `~/Library/Application Support/ResearchHub/`
- `papers/` - Imported PDF files
- `researchhub-data.json` - Paper metadata, categories, highlights, projects
- `notebooks/` - Markdown note files

**Development Mode:** Uses `./data/` in project root

### Resetting the App

To start fresh (deletes all data):
```bash
# macOS
rm -rf ~/Library/Application\ Support/ResearchHub/

# Or just the data file to keep PDFs
rm ~/Library/Application\ Support/ResearchHub/researchhub-data.json
```

### Debug Mode

Enable verbose logging:
```bash
# Set environment variable before running
DEBUG=* npm run dev
```

## Contributing

When contributing or extending the codebase:

1. **Run TypeScript compilation** after changes to `electron/` files
2. **Test import flows** with various identifier types
3. **Check error handling** for network failures
4. **Verify IPC handler** registration if adding new APIs
5. **Update types.ts** when adding new API methods
6. **Document new features** in this README

## Future Enhancements

See the "Future Enhancements (Post-MVP)" section below for planned features including:
- Grid/list view toggle for library
- Dark mode support
- Enhanced PDF viewer controls
- Full-text search across all papers
- Reading queue/reading list
- Cloud sync (optional, encrypted)
- Collaborative annotations
- PDF OCR for scanned papers
- Citation export improvements

---

# 🚀 Implementation Roadmap

This section outlines the comprehensive improvement plan to align the app with the original vision and enhance overall quality.

## Recent Improvements (Latest Session)

### ✅ Enhanced Paper Import System
- **NEW: PubMed/PMID Support** - Import biomedical papers directly from PubMed
- **NEW: PMC Support** - Import from PubMed Central with PDF downloads
- **NEW: bioRxiv Support** - Import biology preprints with full metadata
- **NEW: medRxiv Support** - Import medical preprints with full metadata
- **NEW: Batch Import** - Import multiple papers at once with progress tracking
- **IMPROVED: Download Reliability** - Automatic retry with exponential backoff (3 attempts)
- **IMPROVED: Error Handling** - Better error messages and validation
- **IMPROVED: Identifier Recognition** - Smarter parsing of various ID formats

### Previously Completed Features

#### A. Category System with Color Coding ✅
- Full category management with visual color coding
- Drag-and-drop papers between categories
- Category filtering in library view
- Default "Uncategorized" category

#### B. Reading Progress Tracking ✅
- View count per paper
- Time spent reading (auto-tracked)
- Scroll position/page progress
- Progress indicators on paper cards
- Analytics dashboard

#### C. macOS Native Integration ✅
- Native application menu bar with standard menus
- Keyboard shortcut handlers throughout app
- Register as PDF file handler
- Proper window management
- macOS-style preferences window
- Native dialogs

#### D. Critical Bug Fixes & Stability ✅
- PDF blob URL memory leak fixes
- Error boundaries in React components
- Retry logic and better fallbacks for PDF parsing
- Loading states for async operations
- User-friendly error messages
- Input validation and sanitization
- Offline detection and graceful degradation

#### E. Enhanced AI Experience ✅
- Multiple AI provider support (OpenAI, Anthropic, Google, xAI, DeepSeek)
- Model selection per provider
- Multi-paper comparison queries
- Context-aware responses from paper text

---

## Future Enhancements (Post-MVP)

### Architecture Improvements:
- [ ] Migrate from JSON to SQLite database for better performance
- [ ] Implement background workers for PDF processing
- [ ] Add full-text search with indexing
- [ ] Implement proper state management (Zustand/Redux)

### Features:
- [ ] Canvas mode for visual concept mapping
- [ ] Audio summaries (text-to-speech)
- [ ] Citation export (BibTeX, EndNote, RIS)
- [ ] Tags in addition to categories
- [ ] Cloud sync (optional, encrypted)
- [ ] Collaborative annotations (share highlights with team)
- [ ] Advanced search filters (date range, author, citation count)
- [ ] Reading recommendations based on library
- [ ] PDF OCR for scanned papers
- [ ] Reference extraction and linking

### Polish:
- [ ] Dark mode support
- [ ] Customizable themes
- [ ] Accessibility improvements (screen reader support, keyboard navigation)
- [ ] Onboarding tutorial for new users
- [ ] Animated transitions and micro-interactions
- [ ] Export notes as PDF/Markdown
- [ ] Print paper with annotations

---

## Development Guidelines

### Code Quality Standards:
- Write TypeScript with strict mode enabled
- Add JSDoc comments for complex functions
- Use proper error handling (no silent failures)
- Write unit tests for business logic
- Keep components under 300 lines

### Git Workflow:
- Feature branches for each major improvement
- Descriptive commit messages
- Test before committing
- Keep commits atomic and focused

### Testing Checklist:
- [ ] Import various PDF types (scanned, native, large files)
- [ ] Test with empty library state
- [ ] Test with 100+ papers (performance)
- [ ] Test offline behavior
- [ ] Test with different screen sizes
- [ ] Test keyboard shortcuts
- [ ] Test error scenarios (network failures, corrupt PDFs)

---

## Success Metrics

### Performance Targets:
- App launch: < 2 seconds
- PDF import: < 5 seconds for typical paper
- Library load (100 papers): < 1 second
- Search results: < 2 seconds
- Memory usage: < 300MB for typical session

### User Experience:
- Zero data loss (auto-save, crash recovery)
- Clear feedback for all actions
- No UI freezing during operations
- Intuitive navigation (minimal clicks to any feature)

---

## Notes

This roadmap prioritizes features that align with the core vision: a minimalist, offline-first research tool that helps academics understand and organize their papers. Implementation will be iterative with frequent testing and user feedback incorporation.
