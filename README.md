# ResearchHub

ResearchHub is a macOS app for collecting, reading, annotating and understanding research papers. It keeps your library on your own Mac: PDFs, metadata, highlights and notes never leave your computer unless you use an online feature (AI or Discover). AI features use your own API key from the provider you choose.

> **Where are my papers?** In `~/Library/Application Support/researchhub/` on your Mac, not inside the app in Applications. Open it from **Settings → General → Library location → Show in Finder**. See [Your data and privacy](#your-data-and-privacy).

It is built with Electron, React and TypeScript. The design takes cues from [Research by UNMS](https://un.ms/research): a warm, paper-like library with color-coded categories, a full-width reader with margin notes and an AI side panel, and a topic-based Discover page.

---

## Contents

**Using ResearchHub**
- [Download: which file to get](#download-which-file-to-get)
- [Install](#install)
- [Features at a glance](#features-at-a-glance)
- [How to use the app](#how-to-use-the-app)
- [Keyboard shortcuts](#keyboard-shortcuts)
- [Your data and privacy](#your-data-and-privacy)

**Building and maintaining**
- [What's new](#whats-new)
- [Develop and run from source](#develop-and-run-from-source)
- [Rebuild the Mac app](#rebuild-the-mac-app)
- [Update the app](#update-the-app)
- [Signed and notarized builds](#signed-and-notarized-builds)
- [Project layout](#project-layout)
- [Known limitations](#known-limitations)
- [Roadmap](#roadmap)
- [Troubleshooting](#troubleshooting)
- [Changelog](#changelog)

---

## Download: which file to get

Each build produces these files in the project's `release/` folder:

| File | Use it for |
| --- | --- |
| **`ResearchHub-<version>-universal.dmg`** | **The download.** Share this file to install ResearchHub. It works on Apple Silicon and Intel Macs. About 200 MB. |
| `ResearchHub-<version>-universal-mac.zip` | The same app in a zip. An alternative when a DMG is inconvenient (for example, some upload sites). |
| `mac-universal/ResearchHub.app` | The app itself, unpacked. Use it to install on the Mac you built on. |
| `*.blockmap`, `builder-debug.yml`, `*-temp/` | Build by-products for auto-update and debugging. Don't share these. |

The current version is **1.0.0**, so the file to share is `release/ResearchHub-1.0.0-universal.dmg`.

`release/` is not committed to git. To get a DMG to someone, upload it to a file-sharing service, AirDrop it, or attach it to a GitHub Release.

**Requirements:** macOS 10.15 (Catalina) or later, on an Apple Silicon or Intel Mac. The installed app takes about 520 MB.

---

## Install

### On the Mac that built it
Open the DMG and drag **ResearchHub** onto **Applications**, or run:

```bash
ditto release/mac-universal/ResearchHub.app /Applications/ResearchHub.app
```

Then open it from Applications, Launchpad or Spotlight. Apps you build yourself open without any security prompt.

### On someone else's Mac (testers and friends)
Current builds are signed for personal use but **not notarized by Apple**, so macOS asks for confirmation the first time:

1. Open the DMG and drag **ResearchHub** into **Applications**.
2. Open ResearchHub from Applications. macOS says it can't verify the app. Click **Done** (not "Move to Trash").
3. Open **System Settings → Privacy & Security**, scroll down to the message about ResearchHub, click **Open Anyway**, and confirm with your password or Touch ID.
4. From then on it opens normally.

Alternatively, after step 1, run this once in Terminal: `xattr -dr com.apple.quarantine /Applications/ResearchHub.app`

What testers should know:
- Everyone starts with an empty library of their own, stored on their own Mac in `~/Library/Application Support/researchhub/`. Nothing is shared between people.
- AI features need the tester's own API key (Settings → AI models).
- Discover works without any setup.
- Updates arrive as a new DMG; see [Update the app](#update-the-app). Replacing the app keeps all data.

---

## Features at a glance

| Area | What it does |
| --- | --- |
| **Library** | Collections for All papers, Recent, Reading list and your color-coded categories. Card or list layout, filter and sort, reading-progress rings, frequent-author chips, drag a card onto a category to file it. |
| **Adding papers** | PDFs (picker or drag-and-drop), arXiv / DOI / PubMed / PMC / bioRxiv / medRxiv identifiers or links, **Paste a list** to import many links at once, and watch folders that import new PDFs automatically. For DOIs and PubMed IDs the app finds a free PDF (PubMed Central, OpenAlex, arXiv, the publisher). Open With → ResearchHub in Finder also imports a PDF. |
| **Reader** | Full-width PDF reader that opens with the paper's Details beside it, remembers your page, tracks reading progress and time, and zooms smoothly. Papers saved without a PDF have **Find PDF** and **Attach PDF file…**. |
| **Highlights and sticky notes** | Five highlight colors. Pin sticky notes in the left and right margins, linked to their passage and arranged automatically. Click any highlight to open its note. |
| **Side panel** | Details (editable metadata), Highlights (list of all highlights), Notes (a Markdown note per paper) and Ask AI (chat about the paper). |
| **Notebooks** | Markdown notebooks with Write / Split / Preview, `[[wiki links]]` to notes and papers, paper embeds, math, and backlinks. |
| **Search** | Full-text search across titles, abstracts, PDF text, notes and highlights; semantic search for related ideas; saved searches. |
| **Discover** | A "Latest for you" feed of new papers on your topics; search papers (arXiv, PubMed, OpenAlex, Crossref), researchers (OpenAlex, ORCID) and journals; follow topics; add results to your library in one click. |
| **Citation explorer** | A radial graph of the papers a focus paper cites, closely related papers in your library, and external references. |
| **Assistant** | Ask questions across one or more papers: compare them, find where they agree and disagree, or draft a literature review. Works with Anthropic Claude, OpenAI and Google Gemini; the model list comes live from the provider for your key. |
| **Settings and more** | Light, dark or system appearance; citations (BibTeX/RIS); duplicate detection and merge; encrypted backup and restore; **Delete all papers and data** to start over (recoverable from the Trash). |

---

## How to use the app

### 1. Add papers
- Click **Add item** (top right), or press `⌘O` for the file picker.
  - **One item → Choose PDF files…** imports PDFs from your Mac.
  - **One item → import from the web**: paste an arXiv ID or link, a DOI, a PubMed ID (`PMID:36303635`) or a direct PDF link and press `↵`.
  - **Paste a list** imports many at once. Paste links or IDs, one per line, for example:
    ```
    https://arxiv.org/abs/1706.03762
    https://arxiv.org/abs/1810.00825
    https://doi.org/10.1002/hbm.70313
    PMID:40782044
    ```
    A preview shows what each line was recognized as. Bullets and numbering are ignored, repeated lines are skipped, and papers already in your library are flagged (tick the box to include them anyway, which adds a PDF if one is missing). Click **Import N**; each row then shows its progress and result, and **Retry failed** re-runs any that failed. Pasting several lines into the single box switches to this view automatically.
- For a DOI or PubMed ID, ResearchHub looks for a free PDF in this order: PubMed Central's open-access archive, the open-access copies OpenAlex knows about, arXiv, and the publisher's own link. Some publishers (Wiley, bioRxiv, Elsevier…) block downloads by apps, so their own links often fail; the other sources usually have the same paper. If none works, the paper is saved with its details and you can add the PDF later (see [Read](#3-read)).
- Or drag PDFs from Finder anywhere into the window.
- After a PDF import, a review window shows the details read from the PDF. Fix anything that's wrong and click **Save**, or **Skip**.
- If you're viewing a category when you add a paper, the paper is filed in that category.
- **Watch folders** (Settings → Watch folders) import any new PDF saved into a chosen folder, such as your Downloads.

### 2. Organize your library
- The sidebar has **All papers**, **Recent**, **Reading list** and **Discover**, then **My library** with your categories.
- **New category +** creates a category and lets you pick one of 22 colors. Hover over one to rename, recolor or delete it; deleting moves its papers to Uncategorized.
- **Drag a paper card onto a category** in the sidebar to file it, or change the category in the paper's **Details**.
- **Work on several papers at once:** click **Select** above the papers (or `⌘`-click a card), then click the cards you want. `Shift`-click selects everything between two cards, and `⌘A` selects every paper shown. A bar at the bottom then offers **Move to category…**, **Add to / Remove from reading list** and **Delete** (asks first). You can also drag the selection onto a category in the sidebar. `Esc` or **Done** ends selecting.
- Click the **bookmark** on a card to add it to your **Reading list**.
- Above the papers: filter (press `/`), **Sort** (**Year, newest first** is the default; also year oldest first, title A–Z or Z–A, first author's last name, date added, and last opened), and switch between **cards** and **list**. In the list, click the **Title**, **Author**, **Year** or **Opened** column heading to sort by it; click **Title** or **Year** again to reverse. Click an author chip to see only that author's papers.
- Each card's **⋯** menu has: Edit details, Reading list, Ask AI, Explore citations, Copy BibTeX / RIS, Save citation file, and Delete (which asks for confirmation).

### 3. Read
- Click a paper to open it. The PDF opens with the paper's **Details** panel beside it (close it with ✕ or the ⓘ button). The title bar shows where you are (`My Library › ● Category › Paper`) and has buttons for: bookmark, cite, open the source page, and the **Details / Highlights / Notes / Ask AI** panel.
- A paper saved without a PDF shows its abstract with **Find PDF** (searches the open-access sources again and attaches what it finds) and **Attach PDF file…** (pick a PDF you downloaded in your browser).
- The floating bar at the bottom shows the page (type a number to jump), zoom `−` / `+` (or pinch, or press `+` `−` `0`), and a toggle for margin notes.
- **Citations, figures and section links:** click a colored citation number such as `[80]` or a link like "Figure 3" and the reader scrolls to that reference or figure and briefly outlines it. A **← Back to page N** button (or `⌘[`) returns you to where you were reading; it remembers several jumps. This works when the PDF has built-in links, which almost all arXiv and LaTeX papers do. Scanned PDFs or PDFs without links have nothing to click.
- Reopening a paper offers **Continue at page N**. Reading progress and time spent update as you read.

### 4. Highlight and take margin notes
- **Drag over text** in the PDF to select it. The selection follows whole words, stays in its column, and what you see while dragging is exactly what gets highlighted. **Double-click** selects a word and **triple-click** a line. Hold the pointer at the top or bottom edge to keep scrolling; `Esc` clears the selection. A toolbar appears:
  - Click a **color dot** to highlight the text.
  - Click **Note** to highlight it and start a sticky note in the margin.
  - **Explain**, **Define** or **Why it matters** send the passage to Ask AI. **Copy** copies the text.
- Highlighting the same passage again changes its color, and selecting a longer passage around a highlight extends it, so highlights don't pile up.
- **Click any highlight** to open its sticky note, or start one if it has none.
- Sticky notes sit in the **left or right margin** beside their passage, joined by a thin line, and arrange themselves so they never overlap. Long notes are shortened until you click into them.
- A note's **⋯** button shows the quoted passage and lets you **change the color**, **ask AI**, or **delete** the highlight and note.
- The side panel's **Highlights** tab lists every highlight and note in reading order; click one to jump to it.
- Notes save automatically. An empty note disappears when you click away.

### 5. Write notes
- **Paper notes:** the side panel's **Notes** tab keeps a Markdown note for each paper. It's saved in the "Paper Notes" notebook and links back to the paper.
- **Notebooks** (sidebar) hold any other notes in folders. Use **Write**, **Split** or **Preview**; notes save automatically (`⌘S` saves immediately).
- Link with `[[Note name]]` or `[[paper:Title]]`, embed a paper card with `{{paper:Title}}`, and write math as `$x^2$`. Links and backlinks are listed under the preview.

### 6. Find papers
- **Search** (`⌘K`) looks inside your own library. **Full text** matches words in titles, abstracts, PDF text, notes and highlights; **Semantic** finds related ideas. **Save** a search to re-run it later and see what's new.
- **Discover** looks at the wider literature:
  - **Latest for you** shows the newest papers on your followed topics and categories. Choose the time window (week, month, 3 months, year).
  - The search box has three modes: **Papers** (choose sources: arXiv, PubMed, OpenAlex, Crossref; sort by relevance or newest), **Authors** (OpenAlex and ORCID profiles, with each researcher's **Latest papers**) and **Journals** (with each journal's latest papers).
  - **arXiv** searches titles first, so typing a paper's name (`Attention is all you need`, `Set Transformers`) puts that paper at the top; it widens to abstracts when titles find little. arXiv's API often rate-limits; when it does, results come from OpenAlex's copy of arXiv and a note under the results says so.
  - Click a **topic chip** to see its latest papers, and **Follow** it to add it to your feed.
  - **Add to library** imports a result. Papers you already have are marked **In library**.
  - **Google Scholar** opens the same search in your browser. Google Scholar has no public API, so it can't be searched inside the app.

### 7. Explore citations
- **Citation explorer** draws a focus paper in the center with the papers it cites (in your library), closely related papers, and external references around it. Click a library paper to re-center the graph on it.

### 8. Ask AI
- One-time setup: **Settings → AI models**. Choose a provider (**Anthropic Claude**, **OpenAI** or **Google Gemini**), paste your API key (**Get a key** opens the provider's key page), and pick a model.
- The model menu starts with a built-in list of current models (Claude Opus 5.5 / Sonnet 5.5 / Haiku 5.5, GPT-6.2 Astra / Sol, Gemini 4 Carbon / Neon…). Once a key is entered, ResearchHub asks the provider which models your key can use and shows that list instead; it refreshes daily, or click **Refresh models**. **Custom model ID…** accepts any other ID.
- With Claude Opus 5.5, Opus 5, Sonnet 5.5 and Fable 5.x, ResearchHub turns on Anthropic's server-side fallback: if Claude's safety filter declines a question, Anthropic answers it with a fallback model and a note says so.
- **Ask AI** in the reader answers questions about the open paper.
- **Assistant** (sidebar) uses one or more papers you tick on the left. Use the suggested prompts (Summarize, Compare, Agree vs disagree, Lit review…) or ask your own. Press `↵` to send, `⇧↵` for a new line.

### 9. Settings
- **General:** **Library location** (where your papers are stored, with **Show in Finder**), appearance (System / Light / Dark), an optional OpenAlex API key with **Test key** (raises Discover's rate limit), and the keyboard shortcut list. At the bottom, in a red box, **Delete all papers and data** empties your library: see [Start over](#start-over-delete-all-papers-and-data).
- **AI models:** provider, model (live list from the provider) and API keys.
- **Watch folders**, **Duplicates** (review and merge copies of the same paper) and **Backup** (create or restore a backup file, optionally encrypted with a passphrase).

---

## Keyboard shortcuts

| Shortcut | Action |
| --- | --- |
| `⌘O` | Add PDFs |
| `⌘1` … `⌘6` | Library, Notebooks, Search, Explorer, Assistant, Discover |
| `⌘K` | Search your library |
| `/` | Filter the current collection |
| `⌘\` | Show or hide the sidebar |
| `⌘N` / `⌘S` | New note / save note |
| `⌘,` | Settings |
| `+` `−` `0` or pinch | Zoom the PDF (with the PDF focused) |
| `⌘[` or `⌥←` | Back to where you were after clicking a citation or figure link |
| `⌘`-click / `Shift`-click | Select one more paper / a range of papers in the library |
| `⌘A` | Select every paper shown in the library |
| `↵` / `⇧↵` | Send / new line in AI chat |
| `Esc` | Close a menu, dialog or note; clear a paper selection |

---

## Your data and privacy

### Where your papers are stored

**Everything ResearchHub saves lives in one folder on your Mac:**

```
~/Library/Application Support/researchhub/
```

(`~` is your home folder, so in full: `/Users/<your name>/Library/Application Support/researchhub/`.)

- This is the same folder whether you run ResearchHub from **Applications** or from source. `ResearchHub.app` itself holds no papers, so replacing or deleting the app does not touch your library.
- **To open it:** in ResearchHub, **Settings → General → Library location → Show in Finder** (there are also **Open** buttons for `papers/` and `notebooks/`). Or in Finder choose **Go → Go to Folder…** (`⇧⌘G`) and paste the path above. Finder hides `~/Library` by default, which is why you won't find it by browsing.
- **To move to a new Mac:** quit ResearchHub, copy this folder to the same place on the new Mac, then open ResearchHub there. Or use Settings → Backup.
- Each person who installs ResearchHub gets their own folder on their own Mac.

What's inside:

| Path | Contents |
| --- | --- |
| `researchhub-data.json` | Library: papers, categories, highlights and sticky notes, saved searches, watch folders |
| `papers/` | Your imported PDFs (`<paper-id>.pdf`) |
| `notebooks/<notebook>/<note>.md` | Notes as plain Markdown files |
| `researchhub-data.corrupt-*.json` | A backup kept if the library file was ever damaged and repaired |
| `researchhub-data.pre-legacy-import-*.json`, `.legacy-data-imported` | Backup and marker from the one-time import of older data |

Preferences (appearance, layout, AI keys and models, the OpenAlex key) are stored in the app's local storage, on your Mac.

**What goes online, and only when you use it:**
- **AI features** send your question and text from the selected papers to the AI provider you chose, using your key.
- **Discover** and identifier imports send your search terms or identifiers to arXiv, PubMed (NCBI), OpenAlex, Crossref or ORCID. Fetching a PDF also contacts PubMed Central's open-access archive (hosted on Amazon S3) and the publisher's site.
- Links you click open in your web browser.

Nothing else leaves your Mac. There is no account, analytics or sync.

**Safety:** the library file is written atomically (a temp file, then a rename), so a crash or two saves at once can't corrupt it. If it is ever damaged, ResearchHub saves a copy and recovers what it can. If nothing is recoverable, it shows an error rather than starting empty and overwriting your data. For extra safety, make a backup in Settings → Backup.

**Older data:** builds before 2026-11-28 kept the library in a `data/` folder inside the project. The first launch of a newer build copies it into the folder above, once, without changing the original.

### Start over: delete all papers and data

**Settings → General → Delete all papers and data** (the red box at the bottom) empties your library.

1. Click the red **Delete all papers and data…** button. ResearchHub lists what will go: the number of papers, PDF files (and their size), highlights and sticky notes, categories, and notebook notes. Consider **Create a backup** first.
2. Optionally tick **Also reset settings** to clear appearance, layout, the OpenAlex key and your AI API keys too. Left unticked, your settings and keys stay.
3. Type `DELETE` (capital letters) in the box. **Delete everything** stays disabled until you do.
4. Click **Delete everything**. The window reloads with an empty library.

**It can be undone until you empty the Trash.** Nothing is erased: all library files (`researchhub-data.json`, `papers/`, `notebooks/`, and old `researchhub-data.*.json` backups) are moved together into one folder in the Trash, named `ResearchHub library (deleted <date> <time>)`. To get your library back: quit ResearchHub, open that folder from the Trash, and move everything inside it back into `~/Library/Application Support/researchhub/`, replacing what's there. API keys cleared with **Also reset settings** are erased, not moved to the Trash, so keep a copy of them.

If macOS won't move the files to the Trash, ResearchHub puts everything back where it was, deletes nothing, and shows why.

---

## What's new

Plain-language summary of recent work. Technical details are in the [Changelog](#changelog).

**December 2026: steadier highlighting**
- Dragging to highlight follows whole words and no longer jumps, doubles up or cuts through letters.
- Opening and closing a note no longer redraws the page, so it is smooth.
- Deleting a paper only ever deletes its PDF from the library folder, never a file elsewhere.

**December 2026: citation links, multi-select, sorting**
- Clicking a citation number or "Figure N" in a PDF jumps to that reference or figure and outlines it, with **Back to page N** to return.
- Select several papers (**Select**, `⌘`-click or `Shift`-click) to move them to a category, add them to the reading list, or delete them in one go.
- The library is sorted by year, newest first, by default; you can also sort by title, first author, date added or last opened.
- Categories have 22 colors to choose from (two full rows).

**December 2026: start over**
- **Settings → General → Delete all papers and data** empties your library after you type `DELETE`. The red button lists exactly what will go, and everything goes to the Trash, so you can restore it until you empty the Trash. Resetting settings and API keys is optional.

**December 2026: bulk import, PDF finding, current AI models**
- **Paste a list** in Add item imports many links or IDs at once, with a preview and per-item results.
- DOI and PubMed imports now find the free PDF from PubMed Central, OpenAlex, arXiv or the publisher. Papers saved without a PDF get **Find PDF** and **Attach PDF file…**. Titles no longer show publisher markup such as `<scp>MRI</scp>`.
- arXiv search finds papers by title ("Attention is all you need", "Set Transformers") and keeps working when arXiv's API is busy.
- AI models updated to current Claude, OpenAI and Gemini releases, with a live model list from each provider. xAI and DeepSeek were removed for now.
- An OpenAlex key that OpenAlex rejects no longer breaks Discover; the app searches without it and says why. **Test key** checks a key.
- Opening a paper shows its Details beside the PDF. Settings shows where your library is stored.

**December 2026: a real Mac app**
- ResearchHub builds as a normal Mac app with its own icon. You install it from a DMG into Applications, and one download works on both Apple Silicon and Intel Macs.
- Builds can be shared with friends without an Apple Developer account. Notarized builds are ready to set up for later.

**November 2026: redesign, highlights, better Discover**
- A complete redesign: warm, paper-like look, light and dark themes, a cleaner sidebar, and a card or list library.
- A full-width reader that remembers your page and tracks progress.
- A highlighter with sticky notes in both margins, arranged automatically. Click a highlight to open its note.
- Discover now finds the **latest** papers from arXiv, PubMed and OpenAlex, searches researchers (OpenAlex and ORCID) and journals, and links out to Google Scholar.
- Fixes: PDFs failed to render; the library could appear empty after its data file was damaged; the card menu was hidden behind other cards; long titles covered the title-bar buttons.

---

## Develop and run from source

**Requirements:** macOS, Node.js 20+, npm.

```bash
npm install          # installs dependencies (postinstall rebuilds better-sqlite3, dev-only, for Electron)
npm run dev          # Vite dev server + Electron with hot reload
```

`npm run dev` uses the same library folder as the installed app, so you see your real data.

| Command | What it does |
| --- | --- |
| `npm run dev` | Start Vite on :5173 and launch Electron against it |
| `npm start` | Build everything and launch Electron on the built files (no dev server) |
| `npm run build` | Build the renderer (`dist/`) and main process (`dist-electron/`) |
| `npm run typecheck` | Type-check the renderer and the main process |
| `npm run dist:local` | **Build the Mac app** (universal, ad-hoc signed) into `release/`. No Apple Developer account needed. |
| `npm run dist` | Build the Mac app signed with your Developer ID and notarized (see [Signed and notarized builds](#signed-and-notarized-builds)) |
| `npm run release` | `dist` plus publishing to the GitHub release feed (used by CI) |
| `npm run dist:mas` | Package for the Mac App Store target |
| `npm run rebuild` | Rebuild native modules (`better-sqlite3`, dev-only) for the installed Electron |

---

## Rebuild the Mac app

1. Make and test your changes with `npm run dev`.
2. Bump `"version"` in `package.json` (for example `1.0.0` → `1.0.1`). The version appears in the DMG's file name and in Finder → Get Info, so testers can tell builds apart.
3. Build:
   ```bash
   npm run dist:local
   ```
   This runs the type-checked production build, packages a universal app (Apple Silicon + Intel), ad-hoc signs it, and writes the DMG and zip to `release/`. The first build downloads the Electron runtimes and takes a few minutes; later builds are faster.
4. Share **`release/ResearchHub-<version>-universal.dmg`** (see [Download: which file to get](#download-which-file-to-get)).

How the packaging is set up (`build` in `package.json`):
- **Entry point:** `electron/launcher.js`, which loads `dist-electron/main.js`. The UI is `dist/`.
- **Targets:** `dmg` and `zip`, `universal` architecture.
- **Icon:** `build/icon.png` (1024×1024); electron-builder converts it to `.icns`.
- **PDF association:** ResearchHub registers as a PDF viewer, so Finder's Open With imports the file.
- **Bundle size:** `canvas` and `path2d` (Node-only extras of pdf.js) are excluded and native rebuilds are off (`npmRebuild: false`), because nothing the app loads at runtime is native.

---

## Update the app

### Your own copy
1. Quit ResearchHub.
2. Rebuild (see above).
3. Replace the app: open the new DMG and drag ResearchHub onto Applications (choose **Replace**), or run
   ```bash
   ditto release/mac-universal/ResearchHub.app /Applications/ResearchHub.app
   ```

Your library is stored separately (see [Your data and privacy](#your-data-and-privacy)), so updating never touches papers, notes or highlights.

### Testers' copies
- Send the new DMG. Testers quit ResearchHub, drag the new version into Applications and choose **Replace**. Their data is kept.
- They may need to do the **Open Anyway** step again for a new build.
- There's no automatic updating yet: macOS only allows auto-update for apps signed with an Apple Developer ID. Once you have one, set `build.publish.owner` and `build.publish.repo` in `package.json` (currently placeholders) and publish with `npm run release`. The app checks for updates itself only when a real release feed is configured.

### Dependencies
- `npm outdated` lists newer package versions. After upgrading, run `npm run typecheck` and test in `npm run dev` before rebuilding.
- Keep `pdfjs-dist` at the exact version `react-pdf` uses (currently 4.8.69). A mismatch stops PDFs from rendering.
- Electron 30 is end-of-life; see [Known limitations](#known-limitations) before upgrading it.

---

## Signed and notarized builds

Ad-hoc builds need the "Open Anyway" step on other Macs. To let anyone open ResearchHub normally:

1. Join the [Apple Developer Program](https://developer.apple.com/programs/) (paid, yearly).
2. Create a **Developer ID Application** certificate (Xcode → Settings → Accounts, or developer.apple.com). It installs into your login keychain; `security find-identity -v -p codesigning` should list it.
3. Create an [app-specific password](https://account.apple.com) for your Apple ID, and note your Team ID.
4. Build:
   ```bash
   export APPLE_ID="you@example.com"
   export APPLE_APP_SPECIFIC_PASSWORD="xxxx-xxxx-xxxx-xxxx"
   export APPLE_TEAM_ID="ABCDE12345"
   npm run dist
   ```
   electron-builder signs with your Developer ID (hardened runtime, entitlements in `build/entitlements.mac.plist`) and sends the app to Apple for notarization, which takes a few minutes. The resulting DMG opens on any Mac without warnings.

**Releases from GitHub (CI).** `.github/workflows/release-macos.yml` runs `npm run release` when you push a `v*` tag. Add these repository secrets: `CSC_LINK` (the Developer ID certificate exported as a base64 `.p12`), `CSC_KEY_PASSWORD`, `APPLE_ID`, `APPLE_APP_SPECIFIC_PASSWORD` and `APPLE_TEAM_ID`.

---

## Project layout

```
electron/
  main.ts         Main process: window, menus, IPC handlers, JSON store, PDF parsing,
                  identifier import (arXiv, DOI, PubMed, PMC, bioRxiv, medRxiv), open-access
                  PDF finding, backups, watch folders, citation export, auto-update guard
  ai.ts           AI provider calls (Anthropic, OpenAI, Gemini) and live model lists
  text.ts         Strips publisher markup (<scp>, <jats:p>, entities) from titles/abstracts
  discover.ts     Discover search and feeds: arXiv (with OpenAlex fallback), PubMed (E-utilities),
                  OpenAlex, Crossref, ORCID
  knowledge.ts    Library search (full-text + semantic), duplicates, citation graph
  preload.ts      contextBridge → window.researchAPI (typed in src/types.ts)
  database.ts     SQLite + FTS5 layer: written but not wired in
  launcher.js     App entry point; works around node_modules/electron shadowing the built-in module
src/
  App.tsx         App state, data loading, actions, title bar and view routing
  lib/            api.ts (IPC wrapper), ai.ts (providers, model lists, prompts), highlights.ts,
                  pdfSelection.ts (word-based text selection in PDFs),
                  identifiers.ts (parses pasted link lists), format.ts, view.ts (types, palette, prefs)
  components/     Sidebar, PdfViewer (reader, highlights, sticky notes), ChatPanel, PaperForm,
                  Markdown, icons, ui (Modal, Menu, Segmented, Toast, ProgressRing, EmptyState, Spinner)
  views/          LibraryView, ReaderView, NotebooksView, SearchView, DiscoverView,
                  ExplorerView, AssistantView
  modals/         Add item, import review, category, prompt/confirm, Settings
  notebookLinks.ts  [[wiki link]] and {{paper:…}} resolution for notes
  styles.css      Design tokens (light/dark) and all component styles
build/
  icon.png        App icon source (1024×1024)
  entitlements.mac.plist  Entitlements for signed builds
release/          Build output (DMG, zip, app); not committed
```

The interface talks to the main process only through `window.researchAPI` (see `src/types.ts`). Each method maps to an `ipcMain.handle("research:…")` channel in `electron/main.ts`.

---

## Known limitations

- **Not notarized yet.** Other people must click "Open Anyway" once, and there's no auto-update (see [Signed and notarized builds](#signed-and-notarized-builds)).
- **Large download.** The universal DMG is about 200 MB because it contains the runtime for both Apple Silicon and Intel.
- **Highlights are text-only and single-page.** A selection spanning two pages is highlighted on the first page only. Figures and equations can't be area-highlighted yet. Scanned PDFs without a text layer can't be highlighted.
- **One-word topics are ambiguous in Discover.** A category named "Diffusion" also matches papers on cultural or chemical diffusion. Follow a more specific topic (for example "diffusion models") or turn off sources you don't need.
- **Rate limits.** OpenAlex has a small shared budget without a key (add a free one in Settings → General). PubMed throttles bursts; the app retries once, then shows which source failed. arXiv's API often answers 429 or times out; arXiv searches then use OpenAlex's copy of arXiv for two minutes, which can lag new arXiv submissions by a day or two.
- **Some publishers block PDF downloads by apps** (Wiley, bioRxiv/medRxiv, Elsevier, PubMed Central's web pages). ResearchHub doesn't try to get around those blocks; it uses open-access copies elsewhere, and otherwise saves the paper's details so you can attach the PDF yourself.
- **AI chat is single-turn and not saved.** Each question is answered on its own, and conversations are cleared when the app restarts.
- **API keys are stored unencrypted** in the app's local storage. They should move to the macOS Keychain.
- **Partial write serialization.** Paper edits and reading progress are serialized; some other updates (imports, categories) are not, so two landing at the same instant can drop one change. The file itself can't be corrupted.
- **The whole library file is rewritten on every change.** This is fine for hundreds of papers but will slow down for very large libraries. `electron/database.ts` (SQLite) was started but isn't connected.
- **Paper notes are matched by title.** Renaming a paper starts a new note; the old one stays in "Paper Notes".
- **Built-in model lists age.** The live list (fetched with your key) stays current; the built-in fallback in `src/lib/ai.ts` was checked on 2026-12-05 and needs occasional refreshing.
- **AI answers aren't streamed.** The app waits for the whole answer, so long answers from thinking models can take a while.
- **Electron 30 is end-of-life.** Upgrading past 32 also requires replacing `File.path` (drag-and-drop) with `webUtils.getPathForFile`.
- **No automated tests.** Verification has been manual plus scripted UI runs.

---

## Roadmap

1. **Developer ID signing and notarization**, then auto-updates through GitHub Releases.
2. **Richer annotations:** area highlights over figures, highlights across pages, AI comment threads on a highlight, export of highlights and notes to Markdown.
3. **API keys in the Keychain**, and "Test key" for AI providers (OpenAlex has one).
4. **Multi-turn AI conversations** with saved history per paper.
5. **SQLite storage** (using `electron/database.ts`) with per-record writes and a migration from JSON, which also removes the remaining write race.
6. **Reading-list ordering and goals**, and a "continue reading" shelf.
7. **Category descriptions and sub-categories.**
8. **Tests:** unit tests for `knowledge.ts` and the identifier parsers, plus a Playwright smoke test of the packaged app.
9. **Upgrade Electron**; stream AI answers; bring back xAI and DeepSeek when wanted.

---

## Troubleshooting

**"ResearchHub can't be opened" / "Apple could not verify…" on a tester's Mac.** This is expected for builds that aren't notarized. Follow the **Open Anyway** steps in [Install](#install).

**"ResearchHub is damaged and can't be opened."** The download was altered or not signed. Rebuild with `npm run dist:local` and re-send. As a last resort, a tester can run `xattr -dr com.apple.quarantine /Applications/ResearchHub.app`.

**I deleted my library by mistake.** If you haven't emptied the Trash, it's there as `ResearchHub library (deleted <date> <time>)`. Quit ResearchHub, move everything inside that folder back into `~/Library/Application Support/researchhub/` (replace what's there), and reopen the app. See [Start over](#start-over-delete-all-papers-and-data).

**The installed app shows an empty library.** Make sure it is a build from 2026-11-28 or later. The library lives in `~/Library/Application Support/researchhub/`; check for `researchhub-data.json` there (Settings → General → Show in Finder).

**Discover shows "OpenAlex rejected your API key".** OpenAlex didn't recognize the key in Settings → General, so the search ran without it. Click **Test key**. A brand-new key only works after you click the link in OpenAlex's activation email. Otherwise copy the key again from openalex.org/settings/api (just the key, with no spaces or quotes), or clear the field.

**Discover says arXiv's search service "returned HTTP 429" or "timed out".** arXiv is rate-limiting. Results still appear, taken from OpenAlex's copy of arXiv, and the app tries arXiv itself again after two minutes.

**A DOI import saved the paper without a PDF.** No open-access copy could be downloaded, often because the publisher blocks apps. Open the paper, click **Find PDF** to try again, or download the PDF in your browser (**Open source**) and click **Attach PDF file…**.

**AI says "HTTP 404 … model may not exist".** The model ID isn't available to your key. Go to Settings → AI models, click **Refresh models**, and pick one from the list.

**`npm run dev` fails with "Electron failed to install correctly" or Electron won't start.** The Electron download may have been skipped. Run:
```bash
node node_modules/electron/install.js
```

**Native module error mentioning `better-sqlite3` / `NODE_MODULE_VERSION`.**
```bash
npm run rebuild
```

**Port 5173 already in use.** `npm run dev` frees it automatically. If not: `lsof -ti tcp:5173 | xargs kill -9`.

**PDFs show "could not be rendered".** Check that `pdfjs-dist` in `package.json` matches the version `react-pdf` depends on (`npm ls pdfjs-dist` should show a single version).

**"Your library file is damaged and could not be recovered".** The file is left untouched, and a copy is saved next to it as `researchhub-data.corrupt-<timestamp>.json`. Restore from a backup (Settings → Backup), or repair the JSON by hand. A file that is valid JSON followed by stray characters is repaired automatically.

**Start fresh** (deletes your whole library; make a backup first):
```bash
rm -rf ~/Library/Application\ Support/researchhub
```

---

## Changelog

Newest first. Each entry says what changed, why, and where, so later work can pick up the context.

### 2026-12-30: Highlighting rebuilt, smooth notes, safer PDF deletion
- **Selection** (`src/lib/pdfSelection.ts`, `handleMouseDown` in `src/components/PdfViewer.tsx`). **Why it glitched:** the browser's native selection ran over pdf.js's text layer, which is absolutely positioned spans in a substitute font, so drags through gaps jumped and edges landed inside letters. A page's text layer is now read once into words and lines (cached until the canvas redraws), word edges are aligned to the ink on the canvas, and the drag is handled by the viewer. The live preview and the saved highlight are the same rectangles. The native selection is still set on release so `⌘C` works. A drag that starts on a link selects text; a click still follows the link.
- **Double highlights.** Fills are opaque and `.hl-layer` is blended once (`mix-blend-mode: multiply`), so overlapping bars don't darken. `createHighlight` recolors an existing highlight for the same passage, or extends one that the new passage contains (its note is kept), using `coveredBy()`.
- **Lag when opening or closing a note.** **Why:** the page width depended on whether notes were showing, so every visible PDF page was re-rendered. The width now depends only on the reader width and zoom; `.pdf-track` slides with a transform and pages are memoised (`PdfPage`). Notes may overlap up to 7% of the page's blank margin in narrow windows. Keep page width independent of notes.
- **PDF deletion guard** (`removeSavedPdf` in `electron/main.ts`). Paper records hold absolute `localPath`s, so deleting papers in a *copy* of the library deleted the original's PDFs. Deleting or merging now only removes files directly inside the running library's own `papers/` folder. **When testing on a copied library, rewrite every `localPath` to the copy first.**
- **Verified** with real mouse input on isolated copies: 40 varied drags in a two-column paper plus 52 drags in four other papers, with no edge touching a letter; preview equals saved; no duplicates; 12 open/close rounds with 0 page redraws (the previous build redrew in 13 of 24 actions); notes fit from 1000 to 1700 px wide windows; citation links; zoom; the deletion guard.

### 2026-12-13: Citation/figure links, multi-select, sorting, 22 colors
- **Internal PDF links** (`src/components/PdfViewer.tsx`). **Why they did nothing:** react-pdf's `<Document>` stores `onItemClick` in a `useRef` on first render, when `numPages` was 0 and `offsets` empty, so `scrollToPage` always bailed. `onItemClick` now calls through `jumpToDestinationRef`, reassigned every render. `destinationPoint()` reads the explicit destination (`XYZ`, `FitH/FitBH`, `FitR`) and converts PDF user space to page fractions with `viewport.convertToViewportPoint`; the reader scrolls the target to ~22% from the top and draws `.dest-marker` (an accent band starting at the target's x, so a right-column reference doesn't tint the left column; whole-page outline for `Fit` destinations), which fades after 2.6 s. Each jump pushes the previous scroll position onto `backStack` (max 20); the **← Back to page N** pill and `⌘[` / `⌥←` (window-level listener while the stack is non-empty) pop it. Named destinations (`cite.*`, `figure.caption.*`) are resolved by react-pdf's LinkService.
- **Multi-select** (`src/views/LibraryView.tsx`). **Select** toggles selection mode; `⌘`/`Ctrl`-click, `Shift`-click (range from the last clicked card, anchor read before the state update), `Space` on a focused card, `⌘A` (visible papers) and `Esc`. Selection is pruned to visible papers so filters can't hide what an action touches, and cleared when the collection changes. The sticky `.bulk-bar` has Select all / none, **Move to category…** (menu with ✓ when all are already there), reading-list toggle, Delete, and clear. Dragging a selected card drags the whole selection (custom "N papers" drag image); `App.tsx` tracks `draggedPaperIds`. New IPC `research:update-papers-bulk` (`{categoryId?, readingList?}`) and `research:delete-papers` apply all changes in **one** `withStoreLock` write; `movePaperToCategory` and `deletePaper` are now locked too (before, two quick single-paper writes could drop one another's change). Bulk delete confirms with the count.
- **Sorting.** New keys `year-desc` (default), `year-asc`, `title-asc`, `title-desc`, `author` (first author's family name: the part before a comma, else the last word; then year), `added`, `opened`. Undated or author-less papers go last. Stored under `rh-library-sort-v2` because the old `rh-library-sort` had saved "opened" for everyone. List-view column headings sort.
- **Palette.** `CATEGORY_COLOR_PALETTE` has 22 colors (row 1 bright, row 2 deeper), keeping all 12 earlier ones; `.color-swatches` is an 11-column grid, so it's always two full rows.
- **Verified** with `round8.mjs` on the dev and packaged builds against a scratch copy of the library: default year order (undated last), oldest-first, title, author, the sort menu; 22 swatches in rows of 11; Select + clicks → 3 papers moved to a category in the store; ⌘-click + Shift-click → 5; Esc; ⌘A; bulk reading list; bulk delete with a "Delete 2 papers?" confirmation; dragging a 2-paper selection onto a sidebar category; list header sort and checkboxes; in *Point Transformer V3*, the `[cite.wu2022point]` link on page 1 landed on reference [90] on page 15 (marker within 0.6% of the computed position, on screen), Back returned to the exact scroll position, the Figure 1 link on page 2 landed on page 1, and `⌘[` went back. No console errors.

### 2026-12-05: Delete all papers and data
- **What:** Settings → General ends with a red "Delete all papers and data" section (`DeleteLibrarySection` in `src/modals/SettingsModal.tsx`, `.danger-*` styles in `src/styles.css`). The red button opens an inline confirmation that lists counts (papers, PDF files with size, highlights and sticky notes, categories, notebook notes), offers **Also reset settings**, and enables **Delete everything** only when the field reads exactly `DELETE`. **Cancel** closes it without changes.
- **How:** new IPC `research:reset-library` → `resetLibrary()` in `electron/main.ts`. Under the store lock, after pending writes finish, it closes watch-folder watchers, moves every library entry in `userData` (`researchhub-data*`, `papers/`, `notebooks/`, the unused early `researchhub.db*`, and any leftover staging folder) into `ResearchHub library (deleted YYYY-MM-DD HH.MM.SS)`, and sends that folder to the Trash with `shell.trashItem`. If anything fails, the moved items are renamed back and the error says nothing was deleted. Chromium's own files (Local Storage, caches) are untouched. It keeps or creates `.legacy-data-imported`, so the one-time legacy import can't bring old papers back on the next dev launch, and recreates empty `papers/` and `notebooks/`. The renderer then clears per-paper `rh-last-page:*` keys (or every `rh-*` key when resetting settings), leaves a message in `sessionStorage` (`rh-flash`), and reloads. App shows that message as a toast on load. Toasts longer than 90 characters stay up for 7 s.
- **Why Trash and not delete:** a mistaken reset should be recoverable. The typed `DELETE` and the red styling guard against accidental clicks; the Trash covers a deliberate click that's regretted later.
- `research:get-library-location` now also returns `paperRecords`, `categoryCount`, `highlightCount` and `noteFiles` for the confirmation list. PDFs are counted from `papers/` and shown separately from papers, because that folder can hold PDFs that no paper points to (the user's library has 76 PDFs for 72 papers).
- **Verified:** `reset.mjs` drove the dev and packaged builds against a synthetic two-paper profile (no real library data). Checked: the section and buttons render red; counts are right; the button stays disabled for empty, lower-case `delete` and partial input; Cancel deletes nothing; after **Delete everything** the window reloads empty with the toast; `papers/` and `notebooks/` are empty, old backups are gone, no staging folder remains, the legacy marker is kept; the OpenAlex key survives unless **Also reset settings** is ticked; no console errors. The test folders were confirmed in `~/.Trash`. The full regression (`pkgfull.mjs`) still passes on the packaged build. Not tested: the rollback path when the Trash refuses, which is hard to trigger on purpose.

### 2026-12-05: Bulk import, PDF finding, arXiv search, current AI models
- **Library location shown.** Settings → General opens with "Library location": the `userData` path (`~/Library/Application Support/researchhub/`), PDF count and size, and **Show in Finder** / **Open** buttons. New IPC `research:get-library-location` and `research:reveal-library`. README has a "Where your papers are stored" section.
- **Paste a list.** Add item has **One item** / **Paste a list** modes (`src/modals/Modals.tsx`). `src/lib/identifiers.ts` parses pasted lines (strips bullets, numbering, quotes and markdown links; recognizes arXiv incl. `arxiv.org/abs|pdf`, alphaXiv, Hugging Face papers and `10.48550/arXiv.*` DOIs; DOI; PMID; PMC; bioRxiv/medRxiv; PDF and other URLs), dedupes, and flags papers already in the library. Import uses the existing `batchImportIdentifiers` IPC; rows show live progress from `batch-import-progress` and per-item results, with **Retry failed**. Consecutive arXiv items are spaced 1.5 s apart.
- **Imports reuse existing papers.** `importIdentifier` first looks for the paper in the library (by DOI, arXiv ID, PMID or PMC ID; PubMed records also by their DOI) and returns it, fetching its PDF if missing, instead of creating a duplicate.
- **Open-access PDF resolver** (`findOpenAccessPdfs`, `downloadFirstPdf`, `pdfFromLandingPage` in `electron/main.ts`). **Why:** `https://doi.org/10.1002/hbm.70313` failed because Crossref's only link had `content-type: unspecified`, and Wiley returns 403 to any app. PubMed Central's `/pdf/` pages and bioRxiv now sit behind bot checks, so PubMed/PMC/bioRxiv imports had silently stopped getting PDFs. The resolver tries: NCBI's PMC open-data bucket (`pmc-oa-opendata.s3.amazonaws.com/PMCxxxx.N/PMCxxxx.N.pdf`, an official NCBI distribution), OpenAlex `best_oa_location` and other locations, arXiv, Crossref PDF links, then the landing page's `citation_pdf_url`. It never tries to defeat bot protection. `downloadPdfToTemp` no longer retries 4xx responses or HTML pages. The PMC ID converter moved to `pmc.ncbi.nlm.nih.gov/tools/idconv/api/v1/articles/`, and PMC URLs in the `pmc.ncbi.nlm.nih.gov/articles/PMC…` form are recognized.
- **Find PDF / Attach PDF file…** in the reader for metadata-only papers (IPC `research:find-pdf`, `research:attach-pdf`; `attachPdfFile` keeps the record's details and stores the file as `papers/<id>.pdf`).
- **Markup in titles and abstracts.** New `electron/text.ts` (`cleanMarkup`, `hasMarkup`) strips JATS/HTML tags (`<scp>`, `<i>`, `<sub>`, `<jats:p>`…) and decodes entities (`&#x2009;`). It's used by Crossref/PubMed/bioRxiv parsing, `updatePaper`, `createMetadataOnlyPaper` and Discover. `normalizeStore` cleans existing records on load, so old titles like "Diffusion <scp>MRI</scp>" display correctly. PubMed titles lose their trailing period, and structured abstracts keep their section labels as paragraphs.
- **arXiv search fixed** (`electron/discover.ts`). **Why:** the old query ANDed every word as `all:` terms (`all:is AND all:all AND all:you …`); arXiv doesn't index stopwords, so "Attention is all you need" matched nothing. "Set Transformers" also missed the singular "Set Transformer". Now `arxivQuery(text, "title" | "keywords")` drops stopwords, matches singular and plural forms, and asks for a title phrase or all title words first (arXiv's own relevance order buried the exact title under the 8,506 broad matches). It widens to abstracts when titles return fewer than 10. `rankByTitleMatch` re-ranks locally. arXiv requests are throttled to one per 3.1 s and aren't retried on 429. **Fallback:** on 429, timeout or 503, `searchArxivViaOpenAlex` queries OpenAlex filtered to arXiv (`locations.source.id:S4306400194`), merges duplicate records of one arXiv paper (keeping the fuller title), notes it under the results, and skips arXiv for two minutes. The latest feed uses the same fallback.
- **OpenAlex 401.** **Why:** OpenAlex answers 401 "API key not found" for an unknown or not-yet-activated key, instead of falling back to anonymous access. Keys are now cleaned (`cleanOpenAlexKey` handles quotes, `api_key=` and URLs). A rejected key is remembered for the session and requests are retried without it, with a notice. Settings → General has **Test key** (IPC `research:check-openalex-key`, which calls `/rate-limit`).
- **AI providers** (new `electron/ai.ts`). Providers are now Anthropic, OpenAI and Gemini; xAI and DeepSeek were removed at the user's request (their stored keys are kept). Built-in model lists were checked against each provider's docs on 2026-12-05 (`src/lib/ai.ts`). Defaults: `claude-opus-5-5`, `gpt-6.2-sol`, `gemini-4-neon`. Old saved models (Claude 3.x/4.0, GPT-4.x/5.4, Gemini 1.x/2.x) migrate to the defaults. **Live lists:** `research:list-ai-models` calls Anthropic `GET /v1/models`, OpenAI `GET /v1/models` (filtered to chat models) and Gemini `GET v1beta/models` (filtered to `generateContent`). The list is cached in localStorage (`rh-ai-model-lists-v1`), refreshed daily when Settings → AI models opens, or on **Refresh models**. **Request fixes:** `temperature` removed everywhere (current Claude and GPT models reject it). Anthropic now uses `anthropic-version: 2026-10-21` and `max_tokens: 16000` (it was 1200, too small for models that think first), handles `stop_reason: "refusal"`, and sends `fallbacks: "default"` with beta `server-side-fallback-2026-07-01` for Opus 5.5/5, Sonnet 5.5 and Fable 5.x (retrying without it if rejected). Gemini sends the key in the `x-goog-api-key` header and uses `systemInstruction`. Errors show the provider's message plus a hint.
- **Reader opens with Details.** `openPaper` defaults the side panel to "details"; "Ask AI" still opens the assistant panel.

### 2026-12-05: README reorganized
- Rewrote this README around readers and maintainers: which file to download, installing (including the tester "Open Anyway" steps), a task-by-task usage guide, keyboard shortcuts, data and privacy (what goes online), a plain-language "What's new", and step-by-step rebuild and update instructions.

### 2026-12-05: Installable Mac app
- **Packaging fixed.** `build.files` now includes `electron/launcher.js`, the app's entry point; before this, a packaged app could not start. Removed the missing `build/pdf-icon.icns` reference from the PDF file association. Finder's Open With → ResearchHub already imports the PDF through the existing `open-file` handler.
- **App icon.** Added `build/icon.png` (1024×1024: green tile, paper sheet, serif "R", highlighted line); electron-builder converts it to `.icns`. It was rendered from SVG with headless Chrome, so redraw it the same way to change it.
- **Universal build.** `mac.target` builds `dmg` and `zip` for `universal` (Apple Silicon + Intel in one download). Verified: the binary contains `x86_64` and `arm64`, passes `codesign --verify --deep --strict`, and launches on both architectures (Intel under Rosetta).
- **Smaller bundle.** `better-sqlite3` moved to devDependencies, since nothing loads it at runtime. `canvas`/`path2d` (pdfjs-dist's Node-only optionals) are excluded from `files`, and `npmRebuild: false` skips native rebuilds. The DMG went from 214 MB to 200 MB (sizes as Finder shows them).
- **Scripts.** `dist:local` makes an ad-hoc signed build with no Apple account (identity `-`, hardened runtime off). `dist` makes a Developer ID signed and notarized build. `release` publishes, and CI (`.github/workflows/release-macos.yml`) now runs it.
- **Updater guard.** The auto-updater only runs when `app-update.yml` exists and doesn't contain the placeholder publish owner, and update errors are caught. Ad-hoc builds can't auto-update on macOS anyway.
- `release/` added to `.gitignore`.

### 2026-11-28: Sticky-note polish
- **Options behind a toggle.** Sticky notes show only their text, clamped to about five lines until edited. A **⋯** button reveals the quoted passage, color, page, Ask AI and delete; the tray folds away when focus leaves the note.
- **Click a highlight to open its note.** Clicking a highlight focuses its note, or opens a blank one, and turns margin notes on if they were hidden. The old highlight popover was removed. Empty notes close when you leave them.
- **Two-margin auto layout.** `layoutNotes()` in `src/components/PdfViewer.tsx` places each note on the side where its passage starts and stacks notes so they never overlap. A note switches sides only if staying would push it more than `max(140px, 1.6 × note height)` below its passage. Below a reader width of 980px (`DUAL_MARGIN_MIN_WIDTH`), it uses one right-hand margin. Connectors run to whichever side the note is on.
- Files: `src/components/PdfViewer.tsx` (layout, `StickyNote`), `src/styles.css` (`.sticky-note`, `.sticky-toggle`, `.sticky-options`).

### 2026-11-28: Highlights, multi-source Discover, UI fixes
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

### 2026-11-28: UI redesign and data-safety fixes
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
Round of 2026-12-05 (bulk import, PDFs, arXiv, AI): a Playwright script (`dev.mjs`) drove the dev build (`RH_RENDERER=dist`) against a fresh scratch copy of the library, with stored API keys removed. Checked: titles with markup cleaned on load; opening a paper shows PDF + Details; **Find PDF** attached the PMC copy of `10.1002/hbm.70313` in about 3 s; a pasted list recognized, deduped and imported 3 of 3 (and a PMID resolved to the existing DOI record, with no duplicate); arXiv searches put "Attention Is All You Need" and "Set Transformer: A Framework…" first, both from arXiv's own API (title-first query) and from the OpenAlex fallback when arXiv answered 429 or timed out; a fake OpenAlex key gave results plus the warning, and **Test key** reported it invalid; Settings showed the library path, the three providers and the new models; fake AI keys produced readable 401/400 errors from all three providers. Real AI keys were not used, so the live model-list parsing was checked against the providers' documented response shapes, not a real account. The same script then ran against the packaged universal build (`release/mac-universal/ResearchHub.app`) with the same results before it was copied to /Applications.

Earlier rounds: changes were checked by driving the real Electron app with Playwright (`playwright-core`'s `_electron`) against a **scratch copy** of the user's data, passed with `--user-data-dir`, so the real library was never touched. Each run clicked through the affected flows and took screenshots. The packaged app was tested the same way, by launching `release/mac-universal/ResearchHub.app/Contents/MacOS/ResearchHub` directly. For anything that touches stored data, test this way: never point automated runs at `~/Library/Application Support/researchhub`.
