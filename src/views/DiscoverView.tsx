import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import type {
  DiscoverAuthor,
  DiscoverError,
  DiscoverJournal,
  DiscoverPaper,
  DiscoverSource,
  PaperRecord,
  SavedSearch
} from "../types";
import { api, errorMessage } from "../lib/api";
import { formatAuthors, formatDate } from "../lib/format";
import { readLocal, writeLocal } from "../lib/view";
import { EmptyState, Segmented, Spinner } from "../components/ui";
import {
  IconArrowLeft,
  IconBookmark,
  IconBookmarkFilled,
  IconCheck,
  IconCompass,
  IconExternal,
  IconFile,
  IconPlus,
  IconRefresh,
  IconSearch,
  IconUser
} from "../components/icons";

type Scope = "papers" | "authors" | "journals";
type SortOrder = "relevance" | "recent";
type WindowDays = 7 | 30 | 90 | 365;

type Panel =
  | { kind: "feed" }
  | { kind: "topic"; topic: string }
  | { kind: "search"; query: string; scope: Scope; sort: SortOrder }
  | { kind: "works"; title: string; subtitle?: string; openAlexId?: string; orcid?: string; journal?: boolean; link?: string };

type Results = { papers: DiscoverPaper[]; authors: DiscoverAuthor[]; journals: DiscoverJournal[]; errors: DiscoverError[] };

const ALL_SOURCES: Array<{ id: DiscoverSource; label: string }> = [
  { id: "arxiv", label: "arXiv" },
  { id: "pubmed", label: "PubMed" },
  { id: "openalex", label: "OpenAlex" },
  { id: "crossref", label: "Crossref" }
];

const WINDOWS: Array<{ value: WindowDays; label: string }> = [
  { value: 7, label: "Week" },
  { value: 30, label: "Month" },
  { value: 90, label: "3 months" },
  { value: 365, label: "Year" }
];

const TOPIC_GROUPS: Array<{ field: string; topics: string[] }> = [
  {
    field: "Computer science",
    topics: [
      "Large language models",
      "Diffusion models",
      "Computer vision",
      "Reinforcement learning",
      "Robotics",
      "Graph neural networks",
      "AI safety",
      "Human-computer interaction",
      "Information retrieval",
      "Security and privacy",
      "Distributed systems",
      "Programming languages"
    ]
  },
  {
    field: "Life sciences & medicine",
    topics: ["Neuroscience", "Genomics", "CRISPR", "Immunology", "Single-cell", "Protein structure", "Cancer biology", "Epidemiology"]
  },
  {
    field: "Physical sciences",
    topics: ["Quantum computing", "Condensed matter", "Astrophysics", "Climate science", "Materials science", "Chemistry"]
  },
  {
    field: "Mathematics & statistics",
    topics: ["Probability", "Optimization", "Causal inference", "Graph theory", "Numerical analysis"]
  },
  {
    field: "Social sciences",
    topics: ["Economics", "Psychology", "Cognitive science", "Political science", "Sociology"]
  }
];

const SOURCE_TONE: Record<DiscoverPaper["source"], string> = {
  arXiv: "src-arxiv",
  PubMed: "src-pubmed",
  OpenAlex: "src-openalex",
  Crossref: "src-crossref"
};

// Survives switching views within a session.
const session: {
  panel: Panel;
  query: string;
  scope: Scope;
  sort: SortOrder;
  cache: Map<string, Results>;
  imported: Set<string>;
} = {
  panel: { kind: "feed" },
  query: "",
  scope: "papers",
  sort: "relevance",
  cache: new Map(),
  imported: new Set()
};

const EMPTY: Results = { papers: [], authors: [], journals: [], errors: [] };

function normalizeTitle(value: string) {
  return value.toLowerCase().replace(/[^\p{L}\p{N}]+/gu, " ").trim();
}

function formatPublished(date?: string): string | null {
  if (!date) return null;
  const then = new Date(`${date}T12:00:00`);
  const days = Math.floor((Date.now() - then.getTime()) / 86400000);
  if (days <= 0) return "Today";
  if (days === 1) return "Yesterday";
  if (days < 7) return `${days} days ago`;
  if (days < 31) return `${Math.round(days / 7)} wk ago`;
  return formatDate(then.toISOString());
}

function compactNumber(value?: number): string | null {
  if (value === undefined || value === null) return null;
  if (value >= 1000) return `${(value / 1000).toFixed(value >= 10000 ? 0 : 1)}k`;
  return String(value);
}

function scholarUrl(query: string, scope: Scope): string {
  if (scope === "authors") return `https://scholar.google.com/citations?view_op=search_authors&mauthors=${encodeURIComponent(query)}`;
  if (scope === "journals") return `https://scholar.google.com/scholar?q=${encodeURIComponent(`source:"${query}"`)}`;
  return `https://scholar.google.com/scholar?q=${encodeURIComponent(query)}`;
}

type DiscoverViewProps = {
  papers: PaperRecord[];
  topicsForYou: string[];
  followed: SavedSearch[];
  openAlexKey: string;
  request: { kind: "topic" | "search"; value: string; nonce: number } | null;
  onFollow: (topic: string) => void;
  onUnfollow: (savedSearchId: string) => void;
  onAddToLibrary: (paper: DiscoverPaper) => Promise<boolean>;
  onOpenExternal: (url: string) => void;
  onOpenSettings: () => void;
};

export function DiscoverView(props: DiscoverViewProps) {
  const { topicsForYou, followed, openAlexKey } = props;
  const [panel, setPanel] = useState<Panel>(session.panel);
  const [query, setQuery] = useState(session.query);
  const [scope, setScope] = useState<Scope>(session.scope);
  const [sort, setSort] = useState<SortOrder>(session.sort);
  const [sources, setSources] = useState<DiscoverSource[]>(() => {
    const stored = readLocal("rh-discover-sources", "arxiv,pubmed,openalex");
    const parsed = stored.split(",").filter((value): value is DiscoverSource => ALL_SOURCES.some((source) => source.id === value));
    return parsed.length ? parsed : ["arxiv", "pubmed", "openalex"];
  });
  const [windowDays, setWindowDays] = useState<WindowDays>(
    () => Number(readLocal("rh-discover-window", "30", ["7", "30", "90", "365"])) as WindowDays
  );
  const [results, setResults] = useState<Results>(EMPTY);
  const [loading, setLoading] = useState(false);
  const [importing, setImporting] = useState<Set<string>>(new Set());
  const [, forceRender] = useState(0);
  const requestSeq = useRef(0);
  const scrollRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    session.panel = panel;
    session.query = query;
    session.scope = scope;
    session.sort = sort;
  }, [panel, query, scope, sort]);
  useEffect(() => writeLocal("rh-discover-sources", sources.join(",")), [sources]);
  useEffect(() => writeLocal("rh-discover-window", String(windowDays)), [windowDays]);

  const cacheKey = useCallback(
    (target: Panel) => JSON.stringify({ target, sources, windowDays, topics: target.kind === "feed" ? topicsForYou : undefined }),
    [sources, windowDays, topicsForYou]
  );

  const load = useCallback(
    async (target: Panel, force = false) => {
      const key = cacheKey(target);
      const cached = session.cache.get(key);
      if (cached && !force) {
        setResults(cached);
        return;
      }
      const seq = ++requestSeq.current;
      setLoading(true);
      setResults(EMPTY);
      try {
        let next: Results = EMPTY;
        if (target.kind === "feed" || target.kind === "topic") {
          const topics = target.kind === "feed" ? topicsForYou : [target.topic];
          const response = await api("discoverLatest", { topics, sources, sinceDays: windowDays, openAlexKey });
          next = { ...EMPTY, ...response };
        } else if (target.kind === "search") {
          const response = await api("discoverSearch", {
            query: target.query,
            scope: target.scope,
            sources,
            sort: target.sort,
            openAlexKey
          });
          next = response;
        } else {
          const response = await api("discoverWorks", {
            kind: target.journal ? "journal" : "author",
            openAlexId: target.openAlexId,
            orcid: target.orcid,
            openAlexKey
          });
          next = { ...EMPTY, ...response };
        }
        if (seq !== requestSeq.current) return;
        session.cache.set(key, next);
        setResults(next);
      } catch (error) {
        if (seq !== requestSeq.current) return;
        setResults({ ...EMPTY, errors: [{ source: "Discover", message: errorMessage(error, "Request failed.") }] });
      } finally {
        if (seq === requestSeq.current) setLoading(false);
      }
    },
    [cacheKey, topicsForYou, sources, windowDays, openAlexKey]
  );

  // (Re)load whenever the panel or the options that affect it change.
  useEffect(() => {
    if (panel.kind === "feed" && topicsForYou.length === 0) {
      setResults(EMPTY);
      return;
    }
    void load(panel);
  }, [panel, load, topicsForYou.length]);

  const go = (next: Panel) => {
    setPanel(next);
    scrollRef.current?.scrollTo({ top: 0, behavior: "smooth" });
  };

  // Requests from elsewhere (e.g. re-running a saved search).
  useEffect(() => {
    if (!props.request) return;
    if (props.request.kind === "topic") go({ kind: "topic", topic: props.request.value });
    else {
      setQuery(props.request.value);
      setScope("papers");
      go({ kind: "search", query: props.request.value, scope: "papers", sort });
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [props.request?.nonce]);

  const runSearch = () => {
    const trimmed = query.trim();
    if (trimmed) go({ kind: "search", query: trimmed, scope, sort });
  };

  /* ── Library membership ─────────────────────────────────────────── */

  const libraryIndex = useMemo(() => {
    const titles = new Set(props.papers.map((paper) => normalizeTitle(paper.title)));
    const dois = new Set(props.papers.map((paper) => paper.doi?.toLowerCase()).filter(Boolean) as string[]);
    const links = props.papers.map((paper) => `${paper.link ?? ""} ${paper.externalUrl ?? ""}`.toLowerCase()).join(" ");
    return { titles, dois, links };
  }, [props.papers]);

  const inLibrary = (paper: DiscoverPaper) =>
    session.imported.has(paper.id) ||
    libraryIndex.titles.has(normalizeTitle(paper.title)) ||
    Boolean(paper.doi && libraryIndex.dois.has(paper.doi.toLowerCase())) ||
    Boolean(paper.arxivId && libraryIndex.links.includes(paper.arxivId));

  const add = async (paper: DiscoverPaper) => {
    setImporting((current) => new Set(current).add(paper.id));
    const ok = await props.onAddToLibrary(paper);
    if (ok) session.imported.add(paper.id);
    setImporting((current) => {
      const next = new Set(current);
      next.delete(paper.id);
      return next;
    });
    forceRender((value) => value + 1);
  };

  /* ── Follow state ───────────────────────────────────────────────── */

  const followedTopics = followed.filter((entry) => entry.mode === "discovery");
  const followByQuery = new Map(followedTopics.map((entry) => [entry.query.toLowerCase(), entry]));
  const activeTopic = panel.kind === "topic" ? panel.topic : "";
  const activeFollow = activeTopic ? followByQuery.get(activeTopic.toLowerCase()) : undefined;

  const toggleSource = (source: DiscoverSource) =>
    setSources((current) => {
      const next = current.includes(source) ? current.filter((entry) => entry !== source) : [...current, source];
      return next.length ? next : current;
    });

  /* ── Rendering helpers ──────────────────────────────────────────── */

  const sourceChips = (
    <div className="chip-row" role="group" aria-label="Sources">
      {ALL_SOURCES.map((source) => (
        <button
          key={source.id}
          className={`chip chip-sm ${sources.includes(source.id) ? "active" : "outline"}`}
          onClick={() => toggleSource(source.id)}
          aria-pressed={sources.includes(source.id)}
        >
          {sources.includes(source.id) && <IconCheck size={11} />}
          {source.label}
        </button>
      ))}
    </div>
  );

  const topicChip = (topic: string) => {
    const follow = followByQuery.get(topic.toLowerCase());
    return (
      <button
        key={topic}
        className={`chip ${activeTopic.toLowerCase() === topic.toLowerCase() ? "active" : ""}`}
        onClick={() => go({ kind: "topic", topic })}
      >
        {follow && <IconBookmarkFilled size={11} />}
        {topic}
        {follow && follow.alertCount > 0 && <span className="chip-count">{follow.alertCount}</span>}
      </button>
    );
  };

  const header = (() => {
    const back = panel.kind !== "feed" && (
      <button className="btn btn-ghost btn-sm" onClick={() => go({ kind: "feed" })}>
        <IconArrowLeft size={13} /> For you
      </button>
    );
    const windowControl = (panel.kind === "feed" || panel.kind === "topic") && (
      <Segmented<string>
        size="sm"
        value={String(windowDays)}
        onChange={(value) => setWindowDays(Number(value) as WindowDays)}
        options={WINDOWS.map((entry) => ({ value: String(entry.value), label: entry.label }))}
      />
    );
    const refresh = (
      <button className="icon-btn" title="Refresh" aria-label="Refresh" onClick={() => void load(panel, true)} disabled={loading}>
        <IconRefresh size={14} />
      </button>
    );

    if (panel.kind === "feed") {
      return (
        <div className="discover-head">
          <div>
            <h2>Latest for you</h2>
            <p>
              Newest papers {topicsForYou.length ? "matching your followed topics and categories" : "— follow a topic below to personalise this feed"}.
            </p>
          </div>
          {windowControl}
          {refresh}
        </div>
      );
    }
    if (panel.kind === "topic") {
      return (
        <div className="discover-head">
          <div>
            {back}
            <h2>Latest in “{panel.topic}”</h2>
          </div>
          <button
            className={`btn btn-sm ${activeFollow ? "btn-secondary" : "btn-outline-accent"}`}
            onClick={() => (activeFollow ? props.onUnfollow(activeFollow.id) : props.onFollow(panel.topic))}
          >
            {activeFollow ? <IconBookmarkFilled size={12} /> : <IconBookmark size={12} />}
            {activeFollow ? "Following" : "Follow"}
          </button>
          {windowControl}
          {refresh}
        </div>
      );
    }
    if (panel.kind === "search") {
      const count = panel.scope === "papers" ? results.papers.length : panel.scope === "authors" ? results.authors.length : results.journals.length;
      return (
        <div className="discover-head">
          <div>
            {back}
            <h2>
              {panel.scope === "papers" ? "Papers" : panel.scope === "authors" ? "Researchers" : "Journals"} for “{panel.query}”
              {!loading && <span className="count"> {count}</span>}
            </h2>
          </div>
          <button className="btn btn-ghost btn-sm" onClick={() => props.onOpenExternal(scholarUrl(panel.query, panel.scope))} title="Google Scholar has no public API, so it opens in your browser">
            <IconExternal size={13} /> Google Scholar
          </button>
          {refresh}
        </div>
      );
    }
    return (
      <div className="discover-head">
        <div>
          {back}
          <h2>Latest from {panel.title}</h2>
          {panel.subtitle && <p>{panel.subtitle}</p>}
        </div>
        {panel.link && (
          <button className="btn btn-ghost btn-sm" onClick={() => props.onOpenExternal(panel.link!)}>
            <IconExternal size={13} /> Profile
          </button>
        )}
        {refresh}
      </div>
    );
  })();

  const paperCard = (paper: DiscoverPaper) => {
    const already = inLibrary(paper);
    const busy = importing.has(paper.id);
    const published = formatPublished(paper.date);
    const citations = compactNumber(paper.citationCount);
    return (
      <article key={paper.id} className="result-card">
        <div className="badges">
          <span className={`badge ${SOURCE_TONE[paper.source]}`}>{paper.source}</span>
          {published && <span className="badge solid" title={paper.date}>{published}</span>}
          {paper.venue && <span className="badge solid venue" title={paper.venue}>{paper.venue}</span>}
          {citations && paper.citationCount! > 0 && <span className="badge solid">{citations} citations</span>}
          {panel.kind === "feed" && paper.topic && <span className="badge accent">{paper.topic}</span>}
          {already && (
            <span className="badge accent">
              <IconCheck size={11} /> In library
            </span>
          )}
        </div>
        <h3>{paper.title}</h3>
        <p className="meta">{formatAuthors(paper.authors, 6)}</p>
        {paper.abstract && <p className="snippet">{paper.abstract}</p>}
        <div className="actions">
          {paper.importId && !already && (
            <button className="btn btn-primary btn-sm" disabled={busy} onClick={() => void add(paper)}>
              {busy ? <Spinner size={12} /> : <IconPlus size={13} />} Add to library
            </button>
          )}
          {paper.url && (
            <button className="btn btn-secondary btn-sm" onClick={() => props.onOpenExternal(paper.url!)}>
              <IconExternal size={13} /> Open
            </button>
          )}
          {paper.pdfUrl && (
            <button className="btn btn-ghost btn-sm" onClick={() => props.onOpenExternal(paper.pdfUrl!)}>
              <IconFile size={13} /> PDF
            </button>
          )}
        </div>
      </article>
    );
  };

  const authorCard = (author: DiscoverAuthor) => (
    <article key={author.id} className="result-card person-card">
      <div className="avatar">
        <IconUser size={18} />
      </div>
      <div className="grow">
        <div className="badges">
          <span className={`badge ${author.source === "ORCID" ? "src-orcid" : "src-openalex"}`}>{author.source}</span>
          {author.orcid && <span className="badge solid">ORCID {author.orcid}</span>}
          {author.worksCount !== undefined && (
            <span className="badge solid">
              {compactNumber(author.worksCount)} {author.worksCount === 1 ? "work" : "works"}
            </span>
          )}
          {author.citedByCount !== undefined && <span className="badge solid">{compactNumber(author.citedByCount)} citations</span>}
        </div>
        <h3>{author.name}</h3>
        {author.affiliations.length > 0 && <p className="meta">{author.affiliations.join(" · ")}</p>}
        {author.topics.length > 0 && (
          <div className="chip-row" style={{ marginTop: 8 }}>
            {author.topics.map((topic) => (
              <button key={topic} className="chip chip-sm" onClick={() => go({ kind: "topic", topic })}>
                {topic}
              </button>
            ))}
          </div>
        )}
        <div className="actions">
          {(author.openAlexId || author.orcid) && (
            <button
              className="btn btn-primary btn-sm"
              onClick={() =>
                go({
                  kind: "works",
                  title: author.name,
                  subtitle: author.affiliations.join(" · ") || undefined,
                  openAlexId: author.openAlexId,
                  orcid: author.openAlexId ? undefined : author.orcid,
                  link: author.orcid ? `https://orcid.org/${author.orcid}` : undefined
                })
              }
            >
              Latest papers
            </button>
          )}
          {author.orcid && (
            <button className="btn btn-secondary btn-sm" onClick={() => props.onOpenExternal(`https://orcid.org/${author.orcid}`)}>
              <IconExternal size={13} /> ORCID
            </button>
          )}
          <button className="btn btn-ghost btn-sm" onClick={() => props.onOpenExternal(scholarUrl(author.name, "authors"))}>
            <IconExternal size={13} /> Google Scholar
          </button>
        </div>
      </div>
    </article>
  );

  const journalCard = (journal: DiscoverJournal) => (
    <article key={journal.id} className="result-card">
      <div className="badges">
        {journal.type && <span className="badge solid">{journal.type}</span>}
        {journal.issn && <span className="badge solid">ISSN {journal.issn}</span>}
        {journal.worksCount !== undefined && (
          <span className="badge solid">
            {compactNumber(journal.worksCount)} {journal.worksCount === 1 ? "work" : "works"}
          </span>
        )}
      </div>
      <h3>{journal.name}</h3>
      {journal.publisher && <p className="meta">{journal.publisher}</p>}
      <div className="actions">
        <button
          className="btn btn-primary btn-sm"
          onClick={() => go({ kind: "works", title: journal.name, subtitle: journal.publisher, openAlexId: journal.id, journal: true, link: journal.homepage })}
        >
          Latest papers
        </button>
        {journal.homepage && (
          <button className="btn btn-secondary btn-sm" onClick={() => props.onOpenExternal(journal.homepage!)}>
            <IconExternal size={13} /> Homepage
          </button>
        )}
      </div>
    </article>
  );

  const showingAuthors = panel.kind === "search" && panel.scope === "authors";
  const showingJournals = panel.kind === "search" && panel.scope === "journals";
  const items = showingAuthors ? results.authors : showingJournals ? results.journals : results.papers;
  const openAlexLimited = results.errors.some((error) => error.source === "OpenAlex" && /429|budget|limit/i.test(error.message));

  return (
    <div className="view" ref={scrollRef}>
      <div className="view-inner narrow-wide">
        <h1 className="page-title">Discover</h1>
        <p className="page-subtitle">Find new papers, researchers and journals across arXiv, PubMed, OpenAlex, Crossref and ORCID.</p>

        <div className="search-hero">
          <div className="search-field">
            <Segmented<Scope>
              size="sm"
              value={scope}
              onChange={(next) => {
                setScope(next);
                if (panel.kind === "search" && query.trim()) go({ kind: "search", query: query.trim(), scope: next, sort });
              }}
              options={[
                { value: "papers", label: "Papers" },
                { value: "authors", label: "Authors" },
                { value: "journals", label: "Journals" }
              ]}
            />
            <IconSearch size={17} />
            <input
              value={query}
              placeholder={
                scope === "authors" ? "Search researchers by name…" : scope === "journals" ? "Search journals and venues…" : "Search papers by title, keyword or DOI…"
              }
              onChange={(event) => setQuery(event.target.value)}
              onKeyDown={(event) => event.key === "Enter" && runSearch()}
            />
            <button className="btn btn-primary" onClick={runSearch} disabled={!query.trim()}>
              Search
            </button>
          </div>
          <div className="discover-options">
            {(scope === "papers" || panel.kind === "feed" || panel.kind === "topic") && sourceChips}
            {scope === "papers" && (
              <Segmented<SortOrder>
                size="sm"
                value={sort}
                onChange={(next) => {
                  setSort(next);
                  if (panel.kind === "search" && panel.scope === "papers") go({ ...panel, sort: next });
                }}
                options={[
                  { value: "relevance", label: "Relevance" },
                  { value: "recent", label: "Newest" }
                ]}
              />
            )}
            <span className="subtle" style={{ fontSize: 12 }}>
              {scope === "authors" ? "Researchers from OpenAlex and ORCID" : scope === "journals" ? "Journals and venues from OpenAlex" : ""}
            </span>
          </div>
        </div>

        {header}

        {results.errors.length > 0 && (
          <div className="source-errors">
            {results.errors.map((error) => (
              <span key={error.source}>
                <strong>{error.source}:</strong> {error.message}
              </span>
            ))}
            {openAlexLimited && (
              <button className="btn btn-ghost btn-sm" onClick={props.onOpenSettings}>
                Add an OpenAlex key
              </button>
            )}
          </div>
        )}

        {loading && (
          <div className="fill-center" style={{ padding: 48 }}>
            <Spinner size={22} />
          </div>
        )}

        {!loading && panel.kind === "feed" && topicsForYou.length === 0 && (
          <EmptyState icon={<IconCompass size={22} />} title="Build your feed">
            Follow a topic below, or create categories in your library — their newest papers will appear here.
          </EmptyState>
        )}

        {!loading && items.length === 0 && !(panel.kind === "feed" && topicsForYou.length === 0) && (
          <EmptyState icon={<IconCompass size={22} />} title="Nothing found">
            {panel.kind === "feed" || panel.kind === "topic"
              ? "No papers in this time window from the selected sources. Try a longer window or more sources."
              : "Try different keywords or more sources. Discover needs an internet connection."}
          </EmptyState>
        )}

        {!loading && (
          <div className="result-list">
            {showingAuthors
              ? results.authors.map(authorCard)
              : showingJournals
                ? results.journals.map(journalCard)
                : results.papers.map(paperCard)}
          </div>
        )}

        {(panel.kind === "feed" || panel.kind === "topic") && (
          <>
            {(followedTopics.length > 0 || topicsForYou.length > 0) && (
              <div className="topic-section">
                <div className="section-title">Your topics</div>
                <div className="chip-row">
                  {[...new Set([...followedTopics.map((entry) => entry.query), ...topicsForYou])].map(topicChip)}
                </div>
              </div>
            )}
            {TOPIC_GROUPS.map((group) => (
              <div key={group.field} className="topic-section">
                <div className="section-title">{group.field}</div>
                <div className="chip-row">{group.topics.map(topicChip)}</div>
              </div>
            ))}
          </>
        )}
      </div>
    </div>
  );
}
