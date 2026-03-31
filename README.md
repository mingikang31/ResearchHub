# ResearchHub (macOS desktop app)

ResearchHub is a local-first desktop application for organizing research papers, extracting metadata from PDFs, annotating highlights, and exploring scholarly content.

## Features implemented

- Robust PDF import from Finder (drag-and-drop + Browse Files picker fallback)
- Automatic metadata extraction on import:
  - title
  - authors
  - DOI detection
  - reference count estimate (from bibliography/references section)
- Main experience with dedicated views:
  - Home dashboard
  - Library reader
  - AI Understanding panel
  - Scholarly Search panel
  - Discovery Feed panel
- Local personal library with paper cards (title + byline details)
- Built-in PDF reader
- Text and area highlighting with annotation comments
- Highlight persistence per paper (stored locally)
- AI Q&A against selected paper context (OpenAI-compatible key optional)
- Scholarly search integration (OpenAlex + Crossref)
- Discovery feed integration (topic-based recent works from OpenAlex)
- Auto-updater integration for production builds
- Offline-first behavior for core library + reading + annotations

## Stack

- Electron + TypeScript (desktop shell, file handling, persistence)
- React + Vite + TypeScript (UI)
- `pdf-parse` (PDF text and metadata extraction)
- `react-pdf-highlighter` (highlighting and notes)
- JSON file persistence in the Electron user data directory

## Run locally

```bash
npm install
npm run dev
```

## Production build

```bash
npm run build
npm start
```

## Signed macOS bundle + auto-update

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

## Notes on feature parity

This project now includes the major requested functional pillars: import, metadata extraction, reading, annotation, AI assistance, scholarly search, and discovery feed. Proprietary plan gating, billing/credits, and private backend features still require separate service infrastructure.

## Data storage

Data is stored in the Electron user data directory:

- imported PDFs in a `papers` subfolder
- metadata + highlights in `researchhub-data.json`
- notebooks in `notebooks` subfolder

---

# 🚀 Implementation Roadmap

This section outlines the comprehensive improvement plan to align the app with the original vision and enhance overall quality.

## A. Category System with Color Coding [PRIORITY: HIGH]

**Current State**: Papers are stored in a flat list with no organization.

**Target State**: Full category management with visual color coding.

### Tasks:
- [x] Add category data model to backend storage
- [x] Implement category CRUD operations (create, rename, delete, list)
- [x] Add "Uncategorized" default category for new imports
- [x] Update paper model to include category assignment
- [x] Build category sidebar UI with color picker
- [x] Implement drag-and-drop to move papers between categories
- [x] Add category filtering in library view
- [x] Migrate existing papers to "Uncategorized" category

**Estimated Time**: 2-3 hours

---

## B. Reading Progress Tracking [PRIORITY: HIGH]

**Current State**: No tracking of user engagement with papers.

**Target State**: Comprehensive analytics on reading behavior.

### Tasks:
- [x] Add tracking fields to paper model (views, timeSpent, lastOpened, scrollProgress)
- [x] Implement view counter (increment on paper open)
- [x] Add timer to track active reading time
- [x] Track scroll position/page progress in PDF viewer
- [x] Persist progress data on window close/paper switch
- [x] Add progress indicators to paper cards (percentage read)
- [x] Create analytics dashboard showing:
  - Total reading time
  - Papers by completion status
  - Reading activity over time
- [x] Add progress bars and visual indicators

**Estimated Time**: 1-2 hours

---

## C. macOS Native Integration [PRIORITY: HIGH]

**Current State**: Basic Electron window with minimal macOS integration.

**Target State**: Feels native to macOS with proper conventions.

### Tasks:
- [x] Implement native application menu bar with standard menus:
  - File: New, Open, Close, Save (Cmd+N, Cmd+O, Cmd+W, Cmd+S)
  - Edit: Undo, Redo, Cut, Copy, Paste (standard shortcuts)
  - View: Toggle views, zoom controls
  - Window: Minimize, Zoom, Bring All to Front
  - Help: About, Documentation
- [x] Add keyboard shortcut handlers throughout app
- [x] Register as PDF file handler (double-click PDF opens in ResearchHub)
- [x] Implement proper window management (remember size/position)
- [x] Add macOS-style preferences window (Cmd+,)
- [x] Implement native dialogs for confirmations
- [x] Add touch bar support for MacBook Pro (optional)
- [x] Proper app icon and dock integration

**Estimated Time**: 2-3 hours

---

## D. Critical Bug Fixes & Stability [PRIORITY: CRITICAL]

**Current State**: Several memory leaks, error handling gaps, and UX friction.

**Target State**: Rock-solid, production-ready stability.

### Tasks:
- [x] Fix PDF blob URL memory leaks (proper cleanup on unmount/change)
- [x] Add proper error boundaries in React components
- [x] Improve PDF parsing with retry logic and better fallbacks
- [x] Add loading states for all async operations:
  - Import progress
  - Search/discovery loading
  - AI request processing
  - Note saving
- [x] Replace generic error messages with user-friendly descriptions
- [x] Add error logging/reporting (consider Sentry integration)
- [x] Implement rate limiting for API calls (OpenAlex, Crossref)
- [x] Add input validation and sanitization
- [x] Fix race conditions in state updates
- [x] Add offline detection and graceful degradation

**Estimated Time**: 2-3 hours

---

## E. Enhanced AI Experience [PRIORITY: MEDIUM]

**Current State**: AI panel is separate tab, requires manual copy-paste of questions.

**Target State**: Contextual AI that feels integrated into reading flow.

### Tasks:
- [x] Add context menu on text selection: "Explain this", "Summarize", "Define terms"
- [x] Implement inline explanation popovers (appears near selected text)
- [x] Save AI explanations as special highlight type
- [x] Add "Ask about this section" for selected paragraphs
- [x] Improve AI prompts for academic paper understanding
- [x] Add model selection (GPT-4, Claude, etc.)
- [x] Implement caching for repeated questions
- [x] Add AI explanation history per paper
- [x] Create visual distinction for AI-assisted highlights

**Estimated Time**: 2-3 hours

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
