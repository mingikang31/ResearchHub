# ResearchHub

A local-first macOS desktop app for collecting, reading, annotating and understanding research papers, with AI help that uses your own API key. Built with Electron, React and TypeScript. Everything (PDFs, metadata, notes) stays on your Mac.

The design takes cues from [Research by UNMS](https://un.ms/research): a warm, paper-like library with color-coded categories, a full-width reader with an info panel and AI side panel, and a topic-based discovery page.

---

## Contents

- [Features](#features)
- [Using the app](#using-the-app)
- [Build and run](#build-and-run)
- [Where your data lives](#where-your-data-lives)
- [Project layout](#project-layout)
- [Known bugs and limitations](#known-bugs-and-limitations)
- [What to build next](#what-to-build-next)
- [Troubleshooting](#troubleshooting)
- [Changelog](#changelog)

---

## Features

### Library
- **Collections page** for All papers, Recent, Reading list and each category: large title, stats (papers, reading list, finished, total reading time), and frequent-author chips that filter the view.
- **Cards or list layout**, cards tinted by category color, with year, authors, time read and a reading-progress ring.
- **Filter** by title, author, year, DOI or publisher (press `/`), and **sort** by recently opened, recently added, title or year.
- **Categories**: create, rename, recolor and delete them; drag a card onto a sidebar category to file it. New items are filed into the category you are viewing.
- **Reading list**: bookmark any paper from its card, its menu, or the reader.
- **Per-paper actions menu**: edit details, reading list, Ask AI, explore citations, copy BibTeX/RIS, save a citation file, delete (with confirmation).

### Adding papers
- **PDF files** from the picker (`⌘O`) or by dragging them anywhere into the window.
- **Identifiers and links**: arXiv IDs/links, DOIs, PubMed IDs (`PMID:…`), PMC IDs, bioRxiv/medRxiv DOIs, and direct PDF URLs. Paste several, one per line, to batch-import.
- **Metadata review** after a PDF import, prefilled from the PDF.
- **Watch folders**: PDFs saved into a watched folder are imported automatically (Settings → Watch folders).

### Reader
- Full-width PDF reader with a breadcrumb title bar (`My Library › ● Category › Paper`).
- **Only nearby pages render**, so long PDFs open quickly. Floating controls show the page number (type to jump) and zoom (buttons, `+`/`−`/`0`, or pinch).
- **Reading position**: "Continue at page N" when you reopen a paper. **Reading progress** updates as you scroll, and reading time counts only while the window is focused.
- **Highlighter and sticky notes**: select text and pick one of five colors, or choose **Note** to highlight it and pin a sticky note in the margin. **Click any highlight** to open its note, or start one if it has none. Notes sit in the margin on the side where their passage is (left or right of the page), aligned with it, joined by a connector line, and arranged automatically so they never overlap. Notes show only your text, clamped to a few lines until you edit them. The **⋯** button opens the quoted passage, color, Ask AI and delete. An empty note disappears when you leave it. Hide or show all margin notes from the floating controls; narrow windows use a single right-hand margin. Sticky notes are separate from the Markdown notes in the side panel.
- **Select text** for AI actions too: *Explain*, *Define*, *Why it matters* (sent to the AI panel) or *Copy*.
- **Side panel** with four tabs:
  - **Details**: inline-editable metadata (category, title, year, authors, abstract, link, DOI, ISBN, publisher, catalogue, issue, pages, series, custom BibTeX) plus reading stats.
  - **Highlights**: every highlight and sticky note in reading order; click one to jump to it.
  - **Notes**: a Markdown note for this paper, autosaved into the "Paper Notes" notebook with a link back to the paper.
  - **Ask AI**: chat grounded in this paper's text.
- Link-only items (no local PDF) show an abstract card with *Open source* / *Open PDF online*.

### Notebooks
- Folder tree of Markdown notes with note counts and inline create/rename/delete.
- Write, Split or Preview modes. The editor autosaves (`⌘S` saves now) and shows Saved / Edited / Saving status.
- Wiki links: `[[Note name]]`, `[[paper:Title]]`; paper embeds: `{{paper:Title}}`; math with KaTeX (`$x^2$`). Links and backlinks are listed under the preview.

### Search
- **Full-text** search over titles, abstracts, extracted PDF text, notes and highlights; **semantic** search for related ideas.
- **Saved searches** that re-run on click and report how many new matches appeared.

### Discover
- **Latest for you**: a newest-first feed built from your followed topics and categories, pulled from **arXiv, PubMed and OpenAlex** (plus Crossref if enabled). You choose the window (past week, month, 3 months or year). Results must mention a topic in their title or abstract, and topics are interleaved so narrow ones aren't crowded out.
- **Search** with a scope switch:
  - **Papers** across arXiv, PubMed, OpenAlex and Crossref (toggle sources), sorted by relevance or newest.
  - **Authors** from OpenAlex and **ORCID**, showing affiliation, ORCID iD, works, citations and topics, with **Latest papers** by that researcher.
  - **Journals** and venues from OpenAlex, with **Latest papers** from each.
- **Google Scholar** opens in your browser for the same query. It has no public API, so it can't be searched from inside the app.
- **Topic chips** grouped by field. **Follow** a topic to add it to your feed and get a new-results count.
- Results show source, publication date, venue and citations, and are marked **In library** when you already have them. **Add to library** imports by arXiv ID, PubMed ID or DOI.

### Citation explorer
- A radial graph around a focus paper showing papers it cites that are in your library, closely related papers, and external references (by DOI). Click a library node to re-center on it.
- Grouped lists below with *Focus* / *Open* actions and keyword themes.

### Assistant
- Pick one or more context papers, then ask questions, compare, find agreements and disagreements, or draft a literature review.
- Providers: OpenAI, Anthropic, Google Gemini, xAI and DeepSeek, each with preset or custom model IDs. Keys are set in Settings → AI models.

### General
- Light, dark, or follow-the-system appearance; a collapsible sidebar (`⌘\`); native macOS title bar with traffic lights.
- Duplicate detection and merge (Settings → Duplicates).
- Backup and restore, optionally encrypted with a passphrase (Settings → Backup).
- Keyboard: `⌘1`–`⌘6` switch views, `⌘K` search, `/` filter the library, `⌘N` new note, `⌘S` save note, `⌘,` settings.

---

## Using the app

1. **Add papers.** Click **Add item** (top right) and choose PDFs, or paste arXiv IDs, DOIs or links. You can also drop PDFs on the window.
2. **Organize.** Create categories with **New category +** in the sidebar, then drag cards onto them or pick a category in a paper's **Details**. Bookmark papers to build a **Reading list**.
3. **Read.** Click a card. Use the round buttons in the title bar to bookmark, cite, open the source, or open the **Details / Notes / Ask AI** panel. Select text in the PDF to have the AI explain it.
4. **Set up AI** (optional). Open **Settings → AI models**, choose a provider and model, and paste your API key.
5. **Take notes.** Use the reader's **Notes** tab for per-paper notes, or **Notebooks** for anything else. Link papers with `[[paper:Title]]`.
6. **Find more.** **Search** looks inside your library; **Discover** searches the wider literature and topic feeds.

---

## Build and run

**Requirements:** macOS, Node.js 20+, npm.

```bash
npm install          # also rebuilds better-sqlite3 for Electron (postinstall)
npm run dev          # Vite dev server + Electron with hot reload
```

| Command | What it does |
| --- | --- |
| `npm run dev` | Start Vite on :5173 and launch Electron against it |
| `npm start` | Build everything and launch Electron on the built files (no dev server) |
| `npm run build` | Build the renderer (`dist/`) and main process (`dist-electron/`) |
| `npm run typecheck` | Type-check the renderer and the main process |
| `npm run dist` | Package a macOS `.dmg`/`.zip` with electron-builder into `release/` |
| `npm run dist:mas` | Package for the Mac App Store target |
| `npm run rebuild` | Rebuild native modules (`better-sqlite3`) for the installed Electron |

**Releases.** `.github/workflows/release-macos.yml` builds and publishes on `v*` tags. Signing and notarization need the repository secrets `CSC_LINK`, `CSC_KEY_PASSWORD`, `APPLE_ID`, `APPLE_APP_SPECIFIC_PASSWORD` and `APPLE_TEAM_ID`. Also set `build.publish.owner`/`repo` in `package.json`; they are still placeholders.

---

## Where your data lives

All data is in Electron's user-data folder: `~/Library/Application Support/researchhub/`

| Path | Contents |
| --- | --- |
| `researchhub-data.json` | Library: papers, categories, highlights, saved searches, watch folders |
| `papers/` | Imported PDFs (`<paper-id>.pdf`) |
| `notebooks/<notebook>/<note>.md` | Notes as plain Markdown |
| `researchhub-data.corrupt-*.json` | Backup of a damaged store file, written before automatic recovery |
| `researchhub-data.pre-legacy-import-*.json` | Backup taken before importing the legacy `data/` folder |
| `.legacy-data-imported` | Marker so the one-time legacy import runs only once |

Preferences (theme, layout, AI keys and models, the optional OpenAlex key) are stored in the app's local storage. Highlights and sticky notes are stored with the library in `researchhub-data.json`.

**Legacy data.** Earlier builds kept the library in `./data/` inside the project. On first launch, ResearchHub copies those papers, PDFs, categories, highlights and notebooks into the folder above. It is additive: nothing in `./data/` is modified or deleted, and existing records with the same ID win. You can delete `./data/` once you have confirmed everything is there.

**Safety.** Store writes are atomic (temp file + rename) and queued, so overlapping saves cannot interleave. If the store file is damaged, it is backed up and the valid portion is recovered. If nothing can be recovered, the app shows an error instead of starting with an empty library that a later save would overwrite.

---

## Project layout

```
electron/
  main.ts         Main process: window, menus, IPC handlers, JSON store, PDF parsing,
                  identifier import (arXiv, DOI, PubMed, PMC, bioRxiv, medRxiv), AI providers,
                  backups, watch folders, citation export
  knowledge.ts    Library search (full-text + semantic), duplicates, citation graph
  discover.ts     Discover search/feeds: arXiv, PubMed (E-utilities), OpenAlex, Crossref, ORCID
  preload.ts      contextBridge → window.researchAPI (typed in src/types.ts)
  database.ts     SQLite + FTS5 layer — written but NOT wired in (see below)
  launcher.js     Entry point; works around node_modules/electron shadowing the built-in module
src/
  App.tsx         App state, data loading, actions, title bar and view routing
  lib/            api.ts (IPC wrapper), ai.ts (providers, presets, prompts),
                  format.ts, view.ts (types, palette, local prefs)
  components/     Sidebar, PdfViewer, ChatPanel, PaperForm, Markdown, icons, ui (Modal,
                  Menu, Segmented, Toast, ProgressRing, EmptyState, Spinner)
  views/          LibraryView, ReaderView, NotebooksView, SearchView, DiscoverView,
                  ExplorerView, AssistantView
  modals/         Add item, import review, category, prompt/confirm, Settings
  notebookLinks.ts  [[wiki link]] and {{paper:…}} resolution for notes
  styles.css      Design tokens (light/dark) and all component styles
```

The renderer talks to the main process only through `window.researchAPI` (see `src/types.ts`). Each method maps to an `ipcMain.handle("research:…")` channel in `electron/main.ts`.

---

## Known bugs and limitations

- **Highlights are text-only and single-page.** A selection that spans two pages is highlighted on the first page only, and area highlights (figures, equations) aren't supported yet. Highlight positions come from pdf.js's text layer, so scanned PDFs without a text layer can't be highlighted.
- **One-word topics are ambiguous in Discover.** A category named "Diffusion" also matches papers on cultural or chemical diffusion. Follow a more specific topic (for example "diffusion models") for a cleaner feed, or turn off sources you don't need.
- **OpenAlex has a small keyless budget** shared per network. Heavy use can hit rate limits; add a free key in Settings → General. PubMed and arXiv can also rate-limit bursts; the app retries once, then shows which source failed.
- **AI chat is single-turn and in-memory.** Each question is sent on its own, without earlier turns, and conversations are lost when the app restarts.
- **API keys are stored in plain text** in the renderer's local storage. They should move to the macOS Keychain via Electron `safeStorage`.
- **Partial write serialization.** `updatePaper` and `updatePaperProgress` are serialized. Other read-modify-write paths (imports, category and project changes) are not, so two of them landing at the same moment can still drop one update. The file itself can no longer be corrupted.
- **The whole JSON store is rewritten on every change.** That is fine for hundreds of papers but will slow down for very large libraries. `electron/database.ts` (SQLite/FTS5) was started but is not connected.
- **Paper notes are matched by title.** Renaming a paper starts a new note file; the old one remains in "Paper Notes".
- **Discover "Add to library"** imports by arXiv ID, PubMed ID or DOI. Records with none of these fall back to a landing-page URL, which may not be importable.
- **AI model presets are dated** (for example, Claude Sonnet 4). Custom model IDs work, but the presets in `src/lib/ai.ts` should be refreshed.
- **Electron 30 is end-of-life.** Upgrading past 32 also requires replacing `File.path` (used for drag-and-drop) with `webUtils.getPathForFile`.
- **No automated tests.** Verification so far has been manual, plus scripted UI runs.
- **The renderer bundle is about 1 MB** (pdf.js, KaTeX, markdown); views are not code-split yet.

---

## What to build next

1. **Richer annotations**: area highlights (Option-drag over figures), highlights spanning pages, AI comment threads on a highlight, and exporting highlights and notes to Markdown.
2. **Keychain storage for API keys** (`safeStorage`) and a "Test key" button.
3. **Multi-turn AI conversations** with saved history per paper.
4. **Move the store to SQLite** using `electron/database.ts`, with per-record writes and a migration from JSON.
5. **Serialize all store mutations** (or move to SQLite transactions) to remove the remaining lost-update race.
6. **Reading-list ordering and goals**, and a "continue reading" shelf on the library page.
7. **Category descriptions and nesting** (sub-categories).
8. **Tests**: unit tests for `knowledge.ts` and the identifier parsers, plus a Playwright Electron smoke test.
9. **Upgrade Electron** and refresh the AI model presets.

---

## Troubleshooting

**`npm run dev` fails with "Electron failed to install correctly" or Electron won't start.** The Electron binary download may have been skipped. Run:
```bash
node node_modules/electron/install.js
```

**Native module error mentioning `better-sqlite3` / `NODE_MODULE_VERSION`.**
```bash
npm run rebuild
```

**Port 5173 already in use.** `npm run dev` frees it automatically. If not: `lsof -ti tcp:5173 | xargs kill -9`.

**"Your library file is damaged and could not be recovered".** The file is left untouched, and a copy is saved next to it as `researchhub-data.corrupt-<timestamp>.json`. Restore from a backup (Settings → Backup), or repair the JSON by hand. A file that is valid JSON followed by stray characters is repaired automatically.

**Start fresh** (deletes your library):
```bash
rm -rf ~/Library/Application\ Support/researchhub
```

---

## Changelog

Newest first. Each entry says what changed, why, and where, so later work can pick up the context.

### 2026-11-28 — Sticky-note polish
- **Options behind a toggle.** Sticky notes show only their text, clamped to about five lines until edited. A **⋯** button reveals the quoted passage, color, page, Ask AI and delete; the tray folds away when focus leaves the note.
- **Click a highlight to open its note.** Clicking a highlight focuses its note, or opens a blank one, and turns margin notes on if they were hidden. The old highlight popover was removed. Empty notes close when you leave them.
- **Two-margin auto layout.** `layoutNotes()` in `src/components/PdfViewer.tsx` places each note on the side where its passage starts and stacks notes so they never overlap. A note switches sides only if staying would push it more than `max(140px, 1.6 × note height)` below its passage. Below a reader width of 980px (`DUAL_MARGIN_MIN_WIDTH`), it uses one right-hand margin. Connectors run to whichever side the note is on.
- Files: `src/components/PdfViewer.tsx` (layout, `StickyNote`), `src/styles.css` (`.sticky-note`, `.sticky-toggle`, `.sticky-options`).

### 2026-11-28 — Highlights, multi-source Discover, UI fixes
- **Highlighter and sticky notes.** There are five highlight colors, and each highlight can carry a margin note. Highlights are stored through the existing `addHighlight`/`deleteHighlight` IPC as `content: { kind: "rh-text-v1", text, color }`, `position: { pageNumber, rects }` (rects are page-relative fractions) and `comment: { text: note }`. `addHighlight` is now an upsert (same id replaces) and is serialized with `withStoreLock`. A Highlights tab in the reader panel lists all highlights. Files: `src/lib/highlights.ts`, `src/views/ReaderView.tsx` (`useHighlights`, `HighlightList`), `electron/main.ts`.
- **Discover rebuilt** on a new `electron/discover.ts`:
  - Paper search covers arXiv (Atom API), PubMed (E-utilities), OpenAlex and Crossref; author search covers OpenAlex and ORCID; journal search uses OpenAlex.
  - "Latest for you" is built from followed topics and categories. It matches whole phrases, requires every part of a multi-part name like "A/B", and interleaves topics.
  - Google Scholar is a link-out only, because it has no API.
  - PubMed dates use the entrez (appeared) date. OpenAlex results are capped at today because its data includes future-dated records. A 429 response is retried; NCBI calls run in sequence.
  - New IPC: `research:discover-search`, `discover-latest`, `discover-works`. Saved "topic" searches now count new results from this feed.
  - Settings → General has an optional OpenAlex API key, since OpenAlex rate-limits anonymous use.
- **Card menu fix.** Dropdown menus (`Menu` in `src/components/ui.tsx`) render in a portal with fixed positioning and flip upward near the bottom of the window. Neighboring cards no longer cover them, and "Delete paper" is reachable.
- **Long titles.** Breadcrumb crumbs no longer shrink; the current title truncates with an ellipsis.

### 2026-11-28 — UI redesign and data-safety fixes
- **Data safety** (`electron/main.ts`):
  - Store writes are atomic (temp file + rename) and queued.
  - A damaged store is backed up as `*.corrupt-*.json` and recovered; if it can't be recovered, the app reports an error instead of loading an empty library that a later save would persist.
  - Store, PDFs and notes all live in `userData`. The repo's `./data/` folder is imported once and left untouched (marker file `.legacy-data-imported`).
  - `updatePaper` and `updatePaperProgress` are serialized.
  - `rawText` is no longer sent to the renderer.
  - **Why:** a non-atomic write had corrupted the user's real store (a stray trailing `}`), and the app silently showed an empty library.
- **Build and runtime fixes:**
  - `pdfjs-dist` is pinned to 4.8.69 to match react-pdf; the worker version mismatch had stopped every PDF from rendering.
  - `base: "./"` in `vite.config.ts`, because packaged builds would otherwise open blank under `file://`.
  - `npm start` sets `RH_RENDERER=dist`.
  - Navigation guards: external links open in the system browser, and `openExternal` only accepts http(s) and mailto.
  - react-markdown now keeps `rh://` wiki links.
  - The ⌘N, ⌘S and ⌘, menu events are wired up.
- **Redesign, inspired by [Research by UNMS](https://un.ms/research):**
  - Look: warm paper palette, serif display type, light/dark/system themes, native inset title bar.
  - Navigation: sidebar with Recent, Reading list (new `readingList` field) and Discover, plus color-dot categories with drag-to-file; collection pages with tinted cards or a list.
  - Reader: full width, with only nearby pages rendered, page tracking that drives `readingProgress`, a resume prompt, a selection toolbar, and a Details / Notes / Ask AI side panel.
  - Other views: notebooks tree with Write/Split/Preview; Search and Discover split into separate views; radial citation graph; chat-style Assistant; tabbed Settings; batch identifier import.
- **Code structure:** the 3,300-line `App.tsx` was split into `src/lib`, `src/components`, `src/views` and `src/modals`, and about 20 unused files from an abandoned refactor were deleted. The five session-log markdown files were merged into this README.

### How these changes were verified
Changes were checked by driving the real Electron app with Playwright (`playwright-core`'s `_electron`) against a **scratch copy** of the user's data, passed with `--user-data-dir`, so the real library was never touched. Each run clicked through the affected flows and took screenshots. For anything that touches stored data, test the same way: never point automated runs at `~/Library/Application Support/researchhub`.

