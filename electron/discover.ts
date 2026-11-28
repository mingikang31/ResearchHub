// Discover: search and "latest" feeds across arXiv, PubMed, OpenAlex, Crossref and ORCID.
// All requests are anonymous public APIs. Each source fails independently; callers get
// partial results plus a list of per-source errors.

export type DiscoverSource = "arxiv" | "pubmed" | "openalex" | "crossref";

export type DiscoverPaper = {
  id: string;
  source: "arXiv" | "PubMed" | "OpenAlex" | "Crossref";
  title: string;
  authors: string[];
  date?: string;
  year?: number;
  venue?: string;
  abstract?: string;
  url?: string;
  pdfUrl?: string;
  doi?: string;
  arxivId?: string;
  pmid?: string;
  citationCount?: number;
  /** Value to pass to importIdentifier to add this paper to the library. */
  importId?: string;
  /** Which followed topic matched, for "latest for you" feeds. */
  topic?: string;
};

export type DiscoverAuthor = {
  id: string;
  source: "OpenAlex" | "ORCID";
  name: string;
  affiliations: string[];
  orcid?: string;
  openAlexId?: string;
  worksCount?: number;
  citedByCount?: number;
  topics: string[];
};

export type DiscoverJournal = {
  id: string;
  name: string;
  publisher?: string;
  issn?: string;
  type?: string;
  worksCount?: number;
  citedByCount?: number;
  homepage?: string;
};

export type DiscoverError = { source: string; message: string };

export type DiscoverSearchRequest = {
  query: string;
  scope: "papers" | "authors" | "journals";
  sources?: DiscoverSource[];
  sort?: "relevance" | "recent";
  sinceDays?: number;
  openAlexKey?: string;
};

export type DiscoverSearchResponse = {
  papers: DiscoverPaper[];
  authors: DiscoverAuthor[];
  journals: DiscoverJournal[];
  errors: DiscoverError[];
};

export type DiscoverLatestRequest = {
  topics: string[];
  sources?: DiscoverSource[];
  sinceDays?: number;
  openAlexKey?: string;
};

export type DiscoverWorksRequest = {
  kind: "author" | "journal";
  openAlexId?: string;
  orcid?: string;
  openAlexKey?: string;
};

export type DiscoverPapersResponse = { papers: DiscoverPaper[]; errors: DiscoverError[] };

const USER_AGENT = "ResearchHub/1.0 (desktop research manager)";
const DEFAULT_SOURCES: DiscoverSource[] = ["arxiv", "pubmed", "openalex"];

/* ── HTTP helpers ─────────────────────────────────────────────────── */

async function request(url: string, accept: string, label: string, timeoutMs = 20000, attempt = 1): Promise<Response> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    const response = await fetch(url, {
      signal: controller.signal,
      headers: { "User-Agent": USER_AGENT, Accept: accept }
    });
    if (response.status === 429 && attempt < 3) {
      clearTimeout(timer);
      const retryAfter = Number(response.headers.get("retry-after"));
      await new Promise((resolve) => setTimeout(resolve, Number.isFinite(retryAfter) && retryAfter > 0 ? Math.min(retryAfter, 5) * 1000 : 1200 * attempt));
      return request(url, accept, label, timeoutMs, attempt + 1);
    }
    if (!response.ok) {
      const hint = response.status === 429 ? " (rate limited — try again in a minute)" : "";
      throw new Error(`${label} returned HTTP ${response.status}${hint}`);
    }
    return response;
  } catch (error) {
    if ((error as Error).name === "AbortError") throw new Error(`${label} timed out`);
    if (error instanceof TypeError) throw new Error(`${label} is unreachable (offline?)`);
    throw error;
  } finally {
    clearTimeout(timer);
  }
}

async function getJson<T>(url: string, label: string): Promise<T> {
  return (await (await request(url, "application/json", label)).json()) as T;
}

async function getText(url: string, label: string): Promise<string> {
  return (await request(url, "application/xml, text/xml, */*", label)).text();
}

/* ── Small utilities ──────────────────────────────────────────────── */

function isoDate(date: Date): string {
  return date.toISOString().slice(0, 10);
}

function today(): string {
  return isoDate(new Date());
}

function daysAgo(days: number): string {
  return isoDate(new Date(Date.now() - days * 86400000));
}

function decodeEntities(value: string): string {
  return value
    .replace(/<!\[CDATA\[([\s\S]*?)\]\]>/g, "$1")
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/&quot;/g, "\"")
    .replace(/&#39;|&apos;/g, "'")
    .replace(/&#x([0-9a-f]+);/gi, (_m, hex: string) => String.fromCodePoint(parseInt(hex, 16)))
    .replace(/&#(\d+);/g, (_m, dec: string) => String.fromCodePoint(Number(dec)))
    .replace(/&amp;/g, "&");
}

function cleanText(value: string | undefined | null): string {
  return decodeEntities(value ?? "")
    .replace(/<[^>]+>/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

function xmlElement(xml: string, tag: string): string | undefined {
  const escaped = tag.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  return xml.match(new RegExp(`<${escaped}\\b[^>]*>([\\s\\S]*?)<\\/${escaped}>`, "i"))?.[1];
}

function normalizeTitle(title: string): string {
  return title.toLowerCase().replace(/[^\p{L}\p{N}]+/gu, " ").trim();
}

function yearOf(date?: string): number | undefined {
  const year = date ? Number(date.slice(0, 4)) : NaN;
  return Number.isFinite(year) ? year : undefined;
}

function stripDoiPrefix(doi?: string | null): string | undefined {
  return doi ? doi.replace(/^https?:\/\/(dx\.)?doi\.org\//i, "").trim() || undefined : undefined;
}

function abstractFromInvertedIndex(index?: Record<string, number[]> | null): string | undefined {
  if (!index) return undefined;
  const words: Array<[number, string]> = [];
  for (const [word, positions] of Object.entries(index)) for (const position of positions) words.push([position, word]);
  words.sort((a, b) => a[0] - b[0]);
  const text = words.map(([, word]) => word).join(" ");
  return text || undefined;
}

function dedupe(papers: DiscoverPaper[]): DiscoverPaper[] {
  const seen = new Set<string>();
  const result: DiscoverPaper[] = [];
  for (const paper of papers) {
    const keys = [paper.doi?.toLowerCase(), paper.arxivId, normalizeTitle(paper.title)].filter(Boolean) as string[];
    if (keys.some((key) => seen.has(key))) continue;
    keys.forEach((key) => seen.add(key));
    result.push(paper);
  }
  return result;
}

function byDateDesc(a: DiscoverPaper, b: DiscoverPaper): number {
  return (b.date ?? "").localeCompare(a.date ?? "");
}

/** Round-robin merge so each source's best matches stay near the top. */
function interleave(lists: DiscoverPaper[][]): DiscoverPaper[] {
  const result: DiscoverPaper[] = [];
  const longest = Math.max(0, ...lists.map((list) => list.length));
  for (let index = 0; index < longest; index++) {
    for (const list of lists) if (list[index]) result.push(list[index]);
  }
  return result;
}

function sourceLabel(source: DiscoverSource): string {
  return { arxiv: "arXiv", pubmed: "PubMed", openalex: "OpenAlex", crossref: "Crossref" }[source];
}

/* ── arXiv ────────────────────────────────────────────────────────── */

function arxivTerms(text: string): string[] {
  const phrases = [...text.matchAll(/"([^"]+)"/g)].map((match) => match[1].trim()).filter(Boolean);
  const words = text
    .replace(/"[^"]*"/g, " ")
    .replace(/[^\p{L}\p{N}\s-]/gu, " ")
    .split(/\s+/)
    .filter((word) => word.length > 1);
  return [...phrases.map((phrase) => `all:"${phrase}"`), ...words.map((word) => `all:${word}`)];
}

/** A topic like "Attention/Transformers" means work involving both: (attention AND transformers). */
function topicClause(topic: string): string {
  const parts = topic
    .split(/[/,&;|]+/)
    .map((part) => part.replace(/[^\p{L}\p{N}\s-]/gu, " ").replace(/\s+/g, " ").trim())
    .filter((part) => part.length > 1);
  const clauses = parts.map((part) => (part.includes(" ") ? `all:"${part}"` : `all:${part}`));
  return clauses.length > 1 ? `(${clauses.join(" AND ")})` : clauses[0] ?? "";
}

function parseArxivFeed(xml: string): DiscoverPaper[] {
  return xml
    .split(/<entry>/)
    .slice(1)
    .map((chunk) => chunk.split("</entry>")[0])
    .map((entry) => {
      const idUrl = cleanText(xmlElement(entry, "id"));
      const arxivId = idUrl.replace(/^.*\/abs\//, "").replace(/v\d+$/, "");
      const published = cleanText(xmlElement(entry, "published"));
      const pdfUrl = entry.match(/<link[^>]*title="pdf"[^>]*href="([^"]+)"/)?.[1] ?? entry.match(/<link[^>]*href="([^"]+)"[^>]*title="pdf"/)?.[1];
      const category = entry.match(/<arxiv:primary_category[^>]*term="([^"]+)"/)?.[1];
      const journalRef = cleanText(xmlElement(entry, "arxiv:journal_ref"));
      const doi = cleanText(xmlElement(entry, "arxiv:doi")) || undefined;
      const authors = [...entry.matchAll(/<author>\s*<name>([\s\S]*?)<\/name>/g)].map((match) => cleanText(match[1]));
      const date = published.slice(0, 10) || undefined;
      return {
        id: `arxiv:${arxivId}`,
        source: "arXiv" as const,
        title: cleanText(xmlElement(entry, "title")),
        authors,
        date,
        year: yearOf(date),
        venue: journalRef || (category ? `arXiv · ${category}` : "arXiv"),
        abstract: cleanText(xmlElement(entry, "summary")) || undefined,
        url: `https://arxiv.org/abs/${arxivId}`,
        pdfUrl,
        doi,
        arxivId,
        importId: arxivId
      };
    })
    .filter((paper) => paper.title && paper.arxivId);
}

async function searchArxiv(searchQuery: string, sort: "relevance" | "recent", max: number): Promise<DiscoverPaper[]> {
  if (!searchQuery) return [];
  const url =
    `https://export.arxiv.org/api/query?search_query=${encodeURIComponent(searchQuery)}` +
    `&sortBy=${sort === "recent" ? "submittedDate" : "relevance"}&sortOrder=descending&max_results=${max}`;
  return parseArxivFeed(await getText(url, "arXiv"));
}

/* ── PubMed (NCBI E-utilities) ────────────────────────────────────── */

type PubmedSummary = {
  result?: Record<string, unknown> & { uids?: string[] };
};

type PubmedSummaryItem = {
  title?: string;
  epubdate?: string;
  history?: Array<{ pubstatus?: string; date?: string }>;
  authors?: Array<{ name?: string }>;
  sortpubdate?: string;
  pubdate?: string;
  fulljournalname?: string;
  source?: string;
  articleids?: Array<{ idtype?: string; value?: string }>;
};

const MONTHS: Record<string, string> = {
  Jan: "01", Feb: "02", Mar: "03", Apr: "04", May: "05", Jun: "06",
  Jul: "07", Aug: "08", Sep: "09", Oct: "10", Nov: "11", Dec: "12"
};

/**
 * The date a record appeared (entrez date), not the journal issue date, which is often months
 * in the future for print issues. Falls back to the electronic publication date.
 */
function pubmedAppearedDate(item: PubmedSummaryItem): string | undefined {
  const entrez = item.history?.find((entry) => entry.pubstatus === "entrez" || entry.pubstatus === "pubmed")?.date;
  let date = entrez?.slice(0, 10).replace(/\//g, "-");
  if (!date && item.epubdate) {
    const [year, month = "Jan", day = "1"] = item.epubdate.split(" ");
    date = `${year}-${MONTHS[month] ?? "01"}-${day.padStart(2, "0")}`;
  }
  if (!date && item.sortpubdate) date = item.sortpubdate.slice(0, 10).replace(/\//g, "-");
  return date && date > today() ? today() : date;
}

async function searchPubmed(term: string, sort: "relevance" | "recent", max: number, sinceDays?: number): Promise<DiscoverPaper[]> {
  if (!term.trim()) return [];
  const base = "https://eutils.ncbi.nlm.nih.gov/entrez/eutils";
  const window = sinceDays ? `&reldate=${sinceDays}&datetype=pdat` : "";
  const search = await getJson<{ esearchresult?: { idlist?: string[] } }>(
    `${base}/esearch.fcgi?db=pubmed&retmode=json&retmax=${max}&sort=${sort === "recent" ? "pub_date" : "relevance"}&term=${encodeURIComponent(term)}${window}`,
    "PubMed"
  );
  const ids = search.esearchresult?.idlist ?? [];
  if (!ids.length) return [];

  // Sequential on purpose: NCBI allows ~3 anonymous requests per second.
  const summary = await getJson<PubmedSummary>(`${base}/esummary.fcgi?db=pubmed&retmode=json&id=${ids.join(",")}`, "PubMed");
  const abstracts = await getText(`${base}/efetch.fcgi?db=pubmed&retmode=xml&rettype=abstract&id=${ids.join(",")}`, "PubMed")
      .then((xml) => {
        const map = new Map<string, string>();
        for (const article of xml.split(/<PubmedArticle>/).slice(1)) {
          const pmid = cleanText(xmlElement(article, "PMID"));
          const parts = [...article.matchAll(/<AbstractText\b[^>]*>([\s\S]*?)<\/AbstractText>/g)].map((match) => cleanText(match[1]));
          if (pmid && parts.length) map.set(pmid, parts.join(" "));
        }
        return map;
      })
      .catch(() => new Map<string, string>());

  return ids
    .map((pmid) => {
      const item = summary.result?.[pmid] as PubmedSummaryItem | undefined;
      if (!item?.title) return null;
      const doi = item.articleids?.find((entry) => entry.idtype === "doi")?.value;
      const date = pubmedAppearedDate(item);
      return {
        id: `pubmed:${pmid}`,
        source: "PubMed" as const,
        title: cleanText(item.title).replace(/\.$/, ""),
        authors: (item.authors ?? []).map((author) => author.name ?? "").filter(Boolean),
        date,
        year: yearOf(date),
        venue: item.fulljournalname || item.source,
        abstract: abstracts.get(pmid),
        url: `https://pubmed.ncbi.nlm.nih.gov/${pmid}/`,
        doi,
        pmid,
        importId: `PMID:${pmid}`
      } satisfies DiscoverPaper;
    })
    .filter((paper): paper is NonNullable<typeof paper> => Boolean(paper));
}

/* ── OpenAlex ─────────────────────────────────────────────────────── */

type OpenAlexWork = {
  id: string;
  title?: string;
  display_name?: string;
  publication_date?: string;
  doi?: string;
  cited_by_count?: number;
  abstract_inverted_index?: Record<string, number[]> | null;
  ids?: { pmid?: string };
  authorships?: Array<{ author?: { display_name?: string }; raw_author_name?: string }>;
  primary_location?: { landing_page_url?: string; pdf_url?: string; source?: { display_name?: string } | null } | null;
  best_oa_location?: { pdf_url?: string } | null;
};

const WORK_FIELDS =
  "id,title,display_name,publication_date,doi,cited_by_count,abstract_inverted_index,ids,authorships,primary_location,best_oa_location";

function openAlexUrl(path: string, params: Record<string, string | number | undefined>, key?: string): string {
  const search = new URLSearchParams();
  for (const [name, value] of Object.entries(params)) if (value !== undefined && value !== "") search.set(name, String(value));
  if (key?.trim()) search.set("api_key", key.trim());
  return `https://api.openalex.org/${path}?${search.toString()}`;
}

function mapOpenAlexWork(work: OpenAlexWork): DiscoverPaper {
  const doi = stripDoiPrefix(work.doi);
  const pmid = work.ids?.pmid?.replace(/^.*\//, "");
  const pdfUrl = work.best_oa_location?.pdf_url ?? work.primary_location?.pdf_url ?? undefined;
  const url = work.primary_location?.landing_page_url ?? (doi ? `https://doi.org/${doi}` : work.id);
  return {
    id: `openalex:${work.id.replace(/^.*\//, "")}`,
    source: "OpenAlex",
    title: cleanText(work.title ?? work.display_name),
    authors: (work.authorships ?? []).map((entry) => entry.author?.display_name ?? entry.raw_author_name ?? "").filter(Boolean),
    date: work.publication_date,
    year: yearOf(work.publication_date),
    venue: work.primary_location?.source?.display_name,
    abstract: abstractFromInvertedIndex(work.abstract_inverted_index),
    url,
    pdfUrl,
    doi,
    pmid,
    citationCount: work.cited_by_count,
    importId: doi ?? (pmid ? `PMID:${pmid}` : pdfUrl ?? url)
  };
}

async function openAlexWorks(params: {
  search?: string;
  filters?: string[];
  sort?: "relevance" | "recent";
  sinceDays?: number;
  max: number;
  key?: string;
}): Promise<DiscoverPaper[]> {
  // Cap at today: OpenAlex contains some records with future publication dates.
  const filters = [`to_publication_date:${today()}`, ...(params.filters ?? [])];
  if (params.sinceDays) filters.push(`from_publication_date:${daysAgo(params.sinceDays)}`);
  const url = openAlexUrl(
    "works",
    {
      search: params.search,
      filter: filters.join(","),
      sort: params.sort === "recent" || !params.search ? "publication_date:desc" : undefined,
      "per-page": params.max,
      select: WORK_FIELDS
    },
    params.key
  );
  const payload = await getJson<{ results?: OpenAlexWork[] }>(url, "OpenAlex");
  return (payload.results ?? []).map(mapOpenAlexWork).filter((paper) => paper.title);
}

/* ── Crossref ─────────────────────────────────────────────────────── */

type CrossrefItem = {
  DOI?: string;
  title?: string[];
  author?: Array<{ given?: string; family?: string; name?: string }>;
  issued?: { "date-parts"?: number[][] };
  published?: { "date-parts"?: number[][] };
  URL?: string;
  "container-title"?: string[];
  "is-referenced-by-count"?: number;
  abstract?: string;
};

function crossrefDate(item: CrossrefItem): string | undefined {
  const parts = item.published?.["date-parts"]?.[0] ?? item.issued?.["date-parts"]?.[0];
  if (!parts?.[0]) return undefined;
  const [year, month = 1, day = 1] = parts;
  return `${year}-${String(month).padStart(2, "0")}-${String(day).padStart(2, "0")}`;
}

async function searchCrossref(query: string, sort: "relevance" | "recent", max: number, sinceDays?: number): Promise<DiscoverPaper[]> {
  const filters = [`until-pub-date:${today()}`, ...(sinceDays ? [`from-pub-date:${daysAgo(sinceDays)}`] : [])];
  const url =
    `https://api.crossref.org/works?rows=${max}&query.bibliographic=${encodeURIComponent(query)}` +
    `&filter=${filters.join(",")}${sort === "recent" ? "&sort=published&order=desc" : ""}`;
  const payload = await getJson<{ message?: { items?: CrossrefItem[] } }>(url, "Crossref");
  return (payload.message?.items ?? [])
    .map((item) => {
      const date = crossrefDate(item);
      return {
        id: `crossref:${item.DOI}`,
        source: "Crossref" as const,
        title: cleanText(item.title?.[0]),
        authors: (item.author ?? []).map((author) => author.name ?? `${author.given ?? ""} ${author.family ?? ""}`.trim()).filter(Boolean),
        date,
        year: yearOf(date),
        venue: item["container-title"]?.[0],
        abstract: cleanText(item.abstract) || undefined,
        url: item.URL,
        doi: item.DOI,
        citationCount: item["is-referenced-by-count"],
        importId: item.DOI
      } satisfies DiscoverPaper;
    })
    .filter((paper) => paper.title && paper.doi);
}

/* ── Authors & journals ───────────────────────────────────────────── */

async function searchOpenAlexAuthors(query: string, key?: string): Promise<DiscoverAuthor[]> {
  type Author = {
    id: string;
    display_name: string;
    orcid?: string | null;
    works_count?: number;
    cited_by_count?: number;
    last_known_institutions?: Array<{ display_name?: string }>;
    topics?: Array<{ display_name?: string }>;
  };
  const url = openAlexUrl(
    "authors",
    { search: query, "per-page": 10, select: "id,display_name,orcid,works_count,cited_by_count,last_known_institutions,topics" },
    key
  );
  const payload = await getJson<{ results?: Author[] }>(url, "OpenAlex");
  return (payload.results ?? []).map((author) => ({
    id: `openalex:${author.id.replace(/^.*\//, "")}`,
    source: "OpenAlex",
    name: author.display_name,
    affiliations: (author.last_known_institutions ?? []).map((inst) => inst.display_name ?? "").filter(Boolean).slice(0, 2),
    orcid: author.orcid?.replace(/^.*orcid\.org\//, "") || undefined,
    openAlexId: author.id.replace(/^.*\//, ""),
    worksCount: author.works_count,
    citedByCount: author.cited_by_count,
    topics: (author.topics ?? []).map((topic) => topic.display_name ?? "").filter(Boolean).slice(0, 4)
  }));
}

async function searchOrcid(query: string): Promise<DiscoverAuthor[]> {
  type Result = {
    "orcid-id": string;
    "given-names"?: string;
    "family-names"?: string;
    "credit-name"?: string | null;
    "institution-name"?: string[];
  };
  const payload = await getJson<{ "expanded-result"?: Result[] | null }>(
    `https://pub.orcid.org/v3.0/expanded-search/?q=${encodeURIComponent(query)}&rows=10`,
    "ORCID"
  );
  return (payload["expanded-result"] ?? []).map((result) => ({
    id: `orcid:${result["orcid-id"]}`,
    source: "ORCID",
    name: result["credit-name"] || `${result["given-names"] ?? ""} ${result["family-names"] ?? ""}`.trim() || result["orcid-id"],
    affiliations: (result["institution-name"] ?? []).slice(0, 2),
    orcid: result["orcid-id"],
    topics: []
  }));
}

async function searchJournals(query: string, key?: string): Promise<DiscoverJournal[]> {
  type Source = {
    id: string;
    display_name: string;
    host_organization_name?: string;
    issn_l?: string;
    type?: string;
    works_count?: number;
    cited_by_count?: number;
    homepage_url?: string;
  };
  const url = openAlexUrl(
    "sources",
    { search: query, "per-page": 12, select: "id,display_name,host_organization_name,issn_l,type,works_count,cited_by_count,homepage_url" },
    key
  );
  const payload = await getJson<{ results?: Source[] }>(url, "OpenAlex");
  return (payload.results ?? []).map((source) => ({
    id: source.id.replace(/^.*\//, ""),
    name: source.display_name,
    publisher: source.host_organization_name,
    issn: source.issn_l,
    type: source.type,
    worksCount: source.works_count,
    citedByCount: source.cited_by_count,
    homepage: source.homepage_url
  }));
}

/* ── Public API ───────────────────────────────────────────────────── */

async function settle<T>(label: string, task: () => Promise<T>, errors: DiscoverError[], fallback: T): Promise<T> {
  try {
    return await task();
  } catch (error) {
    errors.push({ source: label, message: error instanceof Error ? error.message : String(error) });
    return fallback;
  }
}

export async function discoverSearch(request: DiscoverSearchRequest): Promise<DiscoverSearchResponse> {
  const query = request.query.trim();
  const errors: DiscoverError[] = [];
  const empty: DiscoverSearchResponse = { papers: [], authors: [], journals: [], errors };
  if (!query) return empty;

  if (request.scope === "authors") {
    const [openAlex, orcid] = await Promise.all([
      settle("OpenAlex", () => searchOpenAlexAuthors(query, request.openAlexKey), errors, []),
      settle("ORCID", () => searchOrcid(query), errors, [])
    ]);
    // ORCID profiles already represented by an OpenAlex author are dropped.
    const known = new Set(openAlex.map((author) => author.orcid).filter(Boolean));
    return { ...empty, authors: [...openAlex, ...orcid.filter((author) => !known.has(author.orcid))] };
  }

  if (request.scope === "journals") {
    return { ...empty, journals: await settle("OpenAlex", () => searchJournals(query, request.openAlexKey), errors, []) };
  }

  const sort = request.sort ?? "relevance";
  const sources = request.sources?.length ? request.sources : DEFAULT_SOURCES;
  const tasks = sources.map((source) =>
    settle(
      sourceLabel(source),
      (): Promise<DiscoverPaper[]> => {
        switch (source) {
          case "arxiv":
            return searchArxiv(arxivTerms(query).join(" AND "), sort, 15);
          case "pubmed":
            return searchPubmed(query, sort, 15, request.sinceDays);
          case "crossref":
            return searchCrossref(query, sort, 15, request.sinceDays);
          default:
            return openAlexWorks({ search: query, sort, sinceDays: request.sinceDays, max: 15, key: request.openAlexKey });
        }
      },
      errors,
      [] as DiscoverPaper[]
    )
  );
  const lists = await Promise.all(tasks);
  const since = request.sinceDays ? daysAgo(request.sinceDays) : undefined;
  const filtered = lists.map((list) => (since ? list.filter((paper) => !paper.date || paper.date >= since) : list));
  const capped = filtered.map((list) => list.map((paper) => (paper.date && paper.date > today() ? { ...paper, date: today() } : paper)));
  const merged = dedupe(sort === "recent" ? capped.flat().sort(byDateDesc) : interleave(capped));
  return { ...empty, papers: merged };
}

function escapeRegex(value: string): string {
  return value.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

/** "World Models" matches "world model", "world-models", etc., but not the words scattered apart. */
function topicPattern(part: string): RegExp | null {
  const words = part
    .toLowerCase()
    .replace(/[^\p{L}\p{N}\s-]/gu, " ")
    .split(/[\s-]+/)
    .filter(Boolean)
    .map((word) => `${escapeRegex(word.replace(/(es|s)$/, ""))}(?:s|es)?`);
  return words.length ? new RegExp(`\\b${words.join("[\\s-]+")}\\b`, "iu") : null;
}

function matchTopic(paper: DiscoverPaper, topics: string[]): string | undefined {
  const haystack = `${paper.title} ${paper.abstract ?? ""}`;
  return topics.find((topic) => {
    const patterns = topic
      .split(/[/,&;|]+/)
      .map((part) => topicPattern(part.trim()))
      .filter((pattern): pattern is RegExp => Boolean(pattern));
    return patterns.length > 0 && patterns.every((pattern) => pattern.test(haystack));
  });
}

/** Most recent papers for one or more topics, newest first. */
export async function discoverLatest(request: DiscoverLatestRequest): Promise<DiscoverPapersResponse> {
  const topics = request.topics.map((topic) => topic.trim()).filter(Boolean).slice(0, 6);
  const errors: DiscoverError[] = [];
  if (!topics.length) return { papers: [], errors };

  const sinceDays = request.sinceDays ?? 30;
  const sources = request.sources?.length ? request.sources : DEFAULT_SOURCES;

  const tasks = sources.map((source) =>
    settle(
      sourceLabel(source),
      (): Promise<DiscoverPaper[]> => {
        switch (source) {
          case "arxiv":
            return searchArxiv(topics.map(topicClause).filter(Boolean).join(" OR "), "recent", 40);
          case "pubmed":
            return searchPubmed(topics.map((topic) => `(${topic.split(/[/,&;|]+/).join(" AND ")})`).join(" OR "), "recent", 20, sinceDays);
          case "crossref":
            return searchCrossref(topics.join(" "), "recent", 20, sinceDays);
          default:
            // One title/abstract query per topic so narrow topics are not crowded out by broad ones.
            return Promise.all(
              topics.map((topic) => {
                const parts = topic
                  .split(/[/,&;|]+/)
                  .map((part) => part.replace(/[^\p{L}\p{N}\s-]/gu, " ").replace(/\s+/g, " ").trim())
                  .filter(Boolean);
                const filters = [...parts.map((part) => `title_and_abstract.search:${part}`), "language:en"];
                return parts.length
                  ? openAlexWorks({ filters, sort: "recent", sinceDays, max: 12, key: request.openAlexKey })
                  : Promise.resolve([] as DiscoverPaper[]);
              })
            ).then((lists) => lists.flat());
        }
      },
      errors,
      [] as DiscoverPaper[]
    )
  );

  const since = daysAgo(sinceDays);
  const matched = dedupe((await Promise.all(tasks)).flat())
    .filter((paper) => !paper.date || (paper.date >= since && paper.date <= today()))
    .map((paper) => ({ ...paper, topic: matchTopic(paper, topics) }))
    // Keep only papers that are actually about a requested topic; broad full-text matches are noise.
    .filter((paper) => paper.topic);

  // Newest-first within each topic, then interleave topics (newest topic first) for variety.
  const groups = topics
    .map((topic) => matched.filter((paper) => paper.topic === topic).sort(byDateDesc))
    .filter((group) => group.length)
    .sort((a, b) => byDateDesc(a[0], b[0]));
  const papers = interleave(groups).slice(0, 80);
  return { papers, errors };
}

/** Latest works by an author (OpenAlex id or ORCID iD) or from a journal (OpenAlex source id). */
export async function discoverWorks(request: DiscoverWorksRequest): Promise<DiscoverPapersResponse> {
  const errors: DiscoverError[] = [];
  let filter: string | undefined;
  if (request.kind === "journal" && request.openAlexId) filter = `primary_location.source.id:${request.openAlexId}`;
  else if (request.openAlexId) filter = `authorships.author.id:${request.openAlexId}`;
  else if (request.orcid) filter = `author.orcid:${request.orcid}`;
  if (!filter) return { papers: [], errors };

  const papers = await settle(
    "OpenAlex",
    () => openAlexWorks({ filters: [filter!], sort: "recent", max: 30, key: request.openAlexKey }),
    errors,
    []
  );
  return { papers, errors };
}
