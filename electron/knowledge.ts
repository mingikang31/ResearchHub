type SearchablePaper = {
  id: string;
  title: string;
  authors: string[];
  year?: number;
  abstract?: string;
  summary?: string;
  rawText?: string;
  citationBibtex?: string;
  doi?: string;
  link?: string;
  importedAt: string;
};

type SearchableNote = {
  id: string;
  folder: string;
  fileName: string;
  title: string;
  content: string;
};

type SearchableHighlight = {
  paperId: string;
  text: string;
};

export type LibrarySearchMode = "fulltext" | "semantic";

export type LibrarySearchResult = {
  id: string;
  kind: "paper" | "note";
  title: string;
  subtitle: string;
  snippet: string;
  score: number;
  matchedFields: string[];
  paperId?: string;
  folder?: string;
  fileName?: string;
};

export type DuplicateGroup = {
  id: string;
  reason: "doi" | "title-hash";
  confidence: "high" | "medium";
  paperIds: string[];
  canonicalPaperId: string;
  suggestion: {
    title: string;
    authors: string[];
    doi?: string;
    year?: number;
    abstract?: string;
    link?: string;
    publisher?: string;
    catalogue?: string;
    citationBibtex?: string;
  };
  differingFields: string[];
};

type DuplicateSearchPaper = SearchablePaper & {
  publisher?: string;
  catalogue?: string;
};

export type CitationGraph = {
  focusPaperId: string;
  nodes: Array<{
    id: string;
    label: string;
    year?: number;
    url?: string;
    paperId?: string;
    kind: "focus" | "library" | "reference" | "related";
  }>;
  edges: Array<{
    id: string;
    source: string;
    target: string;
    relation: "cites" | "related";
  }>;
  clusters: string[];
  relatedPaperIds: string[];
};

type NoteLinkItem = {
  folder: string;
  fileName: string;
  content: string;
};

type LinkablePaper = {
  id: string;
  title: string;
};

export type NoteLinkGraph = {
  links: Array<{
    id: string;
    label: string;
    targetType: "paper" | "note";
    paperId?: string;
    folder?: string;
    fileName?: string;
  }>;
  backlinks: Array<{
    id: string;
    label: string;
    folder: string;
    fileName: string;
  }>;
};

const STOPWORDS = new Set([
  "a", "an", "and", "are", "as", "at", "be", "by", "for", "from", "in", "into",
  "is", "it", "of", "on", "or", "that", "the", "to", "with", "we", "this", "these",
  "those", "using", "use", "toward", "towards", "via", "their", "our", "your"
]);

const GRAPH_NOISE_TOKENS = new Set([
  "approach",
  "base",
  "based",
  "data",
  "dataset",
  "datasets",
  "deep",
  "framework",
  "learn",
  "learning",
  "method",
  "methods",
  "model",
  "network",
  "networks",
  "paper",
  "result",
  "results",
  "study",
  "task",
  "tasks",
  "train",
  "training"
]);

function normalizeWhitespace(value: string): string {
  return value.replace(/\s+/g, " ").trim();
}

export function normalizeSearchText(value: string): string {
  return normalizeWhitespace(value.toLowerCase().replace(/[^a-z0-9\s]/g, " "));
}

function stemToken(token: string): string {
  return token
    .replace(/ing$/i, "")
    .replace(/ed$/i, "")
    .replace(/ies$/i, "y")
    .replace(/s$/i, "");
}

export function tokenizeSearchText(value: string): string[] {
  return normalizeSearchText(value)
    .split(" ")
    .map((token) => stemToken(token))
    .filter((token) => token.length > 1 && !STOPWORDS.has(token));
}

function createSnippet(text: string, queryTokens: string[]): string {
  const normalized = normalizeWhitespace(text);
  if (!normalized) {
    return "";
  }

  const lowered = normalized.toLowerCase();
  let hitIndex = -1;
  for (const token of queryTokens) {
    const index = lowered.indexOf(token.toLowerCase());
    if (index !== -1) {
      hitIndex = index;
      break;
    }
  }

  if (hitIndex === -1) {
    return normalized.slice(0, 220);
  }

  const start = Math.max(0, hitIndex - 60);
  const end = Math.min(normalized.length, hitIndex + 180);
  const prefix = start > 0 ? "..." : "";
  const suffix = end < normalized.length ? "..." : "";
  return `${prefix}${normalized.slice(start, end)}${suffix}`;
}

function scoreField(text: string, queryTokens: string[], weight: number): number {
  if (!text) {
    return 0;
  }

  const lowered = text.toLowerCase();
  let score = 0;
  for (const token of queryTokens) {
    if (lowered.includes(token)) {
      score += weight;
    }
  }

  return score;
}

function buildFeatureVector(text: string): Map<number, number> {
  const tokens = tokenizeSearchText(text);
  const vector = new Map<number, number>();

  for (let index = 0; index < tokens.length; index += 1) {
    const token = tokens[index];
    const features = [token];

    if (index < tokens.length - 1) {
      features.push(`${token}_${tokens[index + 1]}`);
    }

    for (const feature of features) {
      let hash = 0;
      for (let i = 0; i < feature.length; i += 1) {
        hash = (hash * 31 + feature.charCodeAt(i)) >>> 0;
      }
      const slot = hash % 384;
      vector.set(slot, (vector.get(slot) ?? 0) + 1);
    }
  }

  return vector;
}

function buildGraphFeatureVector(text: string): Map<number, number> {
  const tokens = tokenizeSearchText(text).filter((token) => !GRAPH_NOISE_TOKENS.has(token));
  const vector = new Map<number, number>();

  for (let index = 0; index < tokens.length; index += 1) {
    const token = tokens[index];
    const features = [token];

    if (index < tokens.length - 1) {
      features.push(`${token}_${tokens[index + 1]}`);
    }

    for (const feature of features) {
      let hash = 0;
      for (let i = 0; i < feature.length; i += 1) {
        hash = (hash * 31 + feature.charCodeAt(i)) >>> 0;
      }
      const slot = hash % 384;
      vector.set(slot, (vector.get(slot) ?? 0) + 1);
    }
  }

  return vector;
}

function cosineSimilarity(left: Map<number, number>, right: Map<number, number>): number {
  let dot = 0;
  let leftNorm = 0;
  let rightNorm = 0;

  for (const value of left.values()) {
    leftNorm += value * value;
  }

  for (const value of right.values()) {
    rightNorm += value * value;
  }

  for (const [slot, leftValue] of left.entries()) {
    dot += leftValue * (right.get(slot) ?? 0);
  }

  if (!leftNorm || !rightNorm) {
    return 0;
  }

  return dot / (Math.sqrt(leftNorm) * Math.sqrt(rightNorm));
}

export function buildLibrarySearchResults(
  query: string,
  papers: SearchablePaper[],
  notes: SearchableNote[],
  highlights: SearchableHighlight[],
  mode: LibrarySearchMode
): LibrarySearchResult[] {
  const trimmed = query.trim();
  if (!trimmed) {
    return [];
  }

  const queryTokens = tokenizeSearchText(trimmed);
  if (queryTokens.length === 0) {
    return [];
  }

  const noteResults = notes.map((note) => {
    if (mode === "semantic") {
      const score = cosineSimilarity(
        buildFeatureVector(trimmed),
        buildFeatureVector(`${note.title}\n${note.content}`)
      );

      return {
        id: note.id,
        kind: "note" as const,
        title: note.title,
        subtitle: `${note.folder} / ${note.fileName.replace(/\.md$/i, "")}`,
        snippet: createSnippet(note.content, queryTokens),
        score,
        matchedFields: score > 0.08 ? ["content"] : [],
        folder: note.folder,
        fileName: note.fileName
      };
    }

    const score =
      scoreField(note.title, queryTokens, 8) +
      scoreField(note.content, queryTokens, 4);

    return {
      id: note.id,
      kind: "note" as const,
      title: note.title,
      subtitle: `${note.folder} / ${note.fileName.replace(/\.md$/i, "")}`,
      snippet: createSnippet(note.content, queryTokens),
      score,
      matchedFields: [
        ...(scoreField(note.title, queryTokens, 1) ? ["title"] : []),
        ...(scoreField(note.content, queryTokens, 1) ? ["content"] : [])
      ],
      folder: note.folder,
      fileName: note.fileName
    };
  });

  const paperResults = papers.map((paper) => {
    const linkedHighlights = highlights
      .filter((highlight) => highlight.paperId === paper.id)
      .map((highlight) => highlight.text)
      .join("\n");

    const combinedAbstract = paper.abstract ?? paper.summary ?? "";
    const body = `${paper.title}\n${paper.authors.join(" ")}\n${combinedAbstract}\n${paper.rawText ?? ""}\n${paper.citationBibtex ?? ""}\n${linkedHighlights}`;

    if (mode === "semantic") {
      const score = cosineSimilarity(
        buildFeatureVector(trimmed),
        buildFeatureVector(body)
      );

      return {
        id: paper.id,
        kind: "paper" as const,
        title: paper.title,
        subtitle: `${paper.authors.slice(0, 3).join(", ") || "Unknown authors"}${paper.year ? ` · ${paper.year}` : ""}`,
        snippet: createSnippet(body, queryTokens),
        score,
        matchedFields: score > 0.08 ? ["semantic"] : [],
        paperId: paper.id
      };
    }

    const titleScore = scoreField(paper.title, queryTokens, 10);
    const authorScore = scoreField(paper.authors.join(" "), queryTokens, 6);
    const abstractScore = scoreField(combinedAbstract, queryTokens, 5);
    const rawTextScore = scoreField(paper.rawText ?? "", queryTokens, 2);
    const citationScore = scoreField(paper.citationBibtex ?? "", queryTokens, 2);
    const highlightScore = scoreField(linkedHighlights, queryTokens, 3);

    return {
      id: paper.id,
      kind: "paper" as const,
      title: paper.title,
      subtitle: `${paper.authors.slice(0, 3).join(", ") || "Unknown authors"}${paper.year ? ` · ${paper.year}` : ""}`,
      snippet: createSnippet(body, queryTokens),
      score: titleScore + authorScore + abstractScore + rawTextScore + citationScore + highlightScore,
      matchedFields: [
        ...(titleScore ? ["title"] : []),
        ...(authorScore ? ["authors"] : []),
        ...(abstractScore ? ["abstract"] : []),
        ...(rawTextScore ? ["pdf"] : []),
        ...(citationScore ? ["citation"] : []),
        ...(highlightScore ? ["highlights"] : [])
      ],
      paperId: paper.id
    };
  });

  return [...paperResults, ...noteResults]
    .filter((result) => result.score > (mode === "semantic" ? 0.08 : 0))
    .sort((left, right) => right.score - left.score)
    .slice(0, 50);
}

function titleHash(title: string): string {
  return normalizeSearchText(title)
    .split(" ")
    .filter((token) => token.length > 2 && !STOPWORDS.has(token))
    .join(" ");
}

function completenessScore(paper: DuplicateSearchPaper): number {
  return [
    paper.title,
    paper.authors.length ? "authors" : "",
    paper.doi,
    paper.abstract ?? paper.summary,
    paper.link,
    paper.publisher,
    paper.catalogue,
    paper.citationBibtex,
    paper.rawText
  ]
    .filter(Boolean)
    .join("\n").length;
}

function mergedSuggestion(papers: DuplicateSearchPaper[]) {
  const byCompleteness = [...papers].sort((left, right) => completenessScore(right) - completenessScore(left));
  const canonical = byCompleteness[0];
  const longestAbstract = [...papers]
    .map((paper) => paper.abstract ?? paper.summary ?? "")
    .sort((left, right) => right.length - left.length)[0];
  const longestCitation = [...papers]
    .map((paper) => paper.citationBibtex ?? "")
    .sort((left, right) => right.length - left.length)[0];

  return {
    canonicalPaperId: canonical.id,
    suggestion: {
      title: byCompleteness.find((paper) => paper.title)?.title ?? canonical.title,
      authors: byCompleteness.find((paper) => paper.authors.length)?.authors ?? canonical.authors,
      doi: byCompleteness.find((paper) => paper.doi)?.doi,
      year: byCompleteness.find((paper) => paper.year)?.year,
      abstract: longestAbstract || undefined,
      link: byCompleteness.find((paper) => paper.link)?.link,
      publisher: byCompleteness.find((paper) => paper.publisher)?.publisher,
      catalogue: byCompleteness.find((paper) => paper.catalogue)?.catalogue,
      citationBibtex: longestCitation || undefined
    }
  };
}

export function buildDuplicateGroups(papers: DuplicateSearchPaper[]): DuplicateGroup[] {
  const groups: DuplicateGroup[] = [];
  const seenIds = new Set<string>();

  const byDoi = new Map<string, DuplicateSearchPaper[]>();
  for (const paper of papers) {
    if (!paper.doi) {
      continue;
    }
    const key = paper.doi.toLowerCase();
    const current = byDoi.get(key) ?? [];
    current.push(paper);
    byDoi.set(key, current);
  }

  for (const [doi, groupPapers] of byDoi.entries()) {
    if (groupPapers.length < 2) {
      continue;
    }

    const merged = mergedSuggestion(groupPapers);
    groups.push({
      id: `doi:${doi}`,
      reason: "doi",
      confidence: "high",
      paperIds: groupPapers.map((paper) => paper.id),
      canonicalPaperId: merged.canonicalPaperId,
      suggestion: merged.suggestion,
      differingFields: ["title", "authors", "abstract", "citationBibtex"]
        .filter((field) => new Set(groupPapers.map((paper) => JSON.stringify((paper as Record<string, unknown>)[field]))).size > 1)
    });
    for (const paper of groupPapers) {
      seenIds.add(paper.id);
    }
  }

  const byTitle = new Map<string, DuplicateSearchPaper[]>();
  for (const paper of papers) {
    if (seenIds.has(paper.id)) {
      continue;
    }

    const key = titleHash(paper.title);
    if (!key) {
      continue;
    }

    const current = byTitle.get(key) ?? [];
    current.push(paper);
    byTitle.set(key, current);
  }

  for (const [key, groupPapers] of byTitle.entries()) {
    if (groupPapers.length < 2) {
      continue;
    }

    const years = new Set(groupPapers.map((paper) => paper.year).filter(Boolean));
    if (years.size > 2) {
      continue;
    }

    const merged = mergedSuggestion(groupPapers);
    groups.push({
      id: `title:${key}`,
      reason: "title-hash",
      confidence: "medium",
      paperIds: groupPapers.map((paper) => paper.id),
      canonicalPaperId: merged.canonicalPaperId,
      suggestion: merged.suggestion,
      differingFields: ["title", "authors", "year", "abstract", "citationBibtex"]
        .filter((field) => new Set(groupPapers.map((paper) => JSON.stringify((paper as Record<string, unknown>)[field]))).size > 1)
    });
  }

  return groups.sort((left, right) => right.paperIds.length - left.paperIds.length);
}

function extractDoiSet(text: string): string[] {
  return Array.from(new Set(text.match(/10\.\d{4,9}\/[-._;()/:A-Z0-9]+/gi) ?? []));
}

function keywordClusters(text: string): string[] {
  const counts = new Map<string, number>();
  for (const token of tokenizeSearchText(text)) {
    counts.set(token, (counts.get(token) ?? 0) + 1);
  }

  return [...counts.entries()]
    .sort((left, right) => right[1] - left[1])
    .slice(0, 8)
    .map(([token]) => token);
}

function graphTokenSet(text: string): Set<string> {
  return new Set(
    tokenizeSearchText(text).filter((token) => !GRAPH_NOISE_TOKENS.has(token))
  );
}

function sharedTokenCount(left: Set<string>, right: Set<string>): number {
  let count = 0;
  for (const token of left) {
    if (right.has(token)) {
      count += 1;
    }
  }
  return count;
}

function overlapRatio(left: Set<string>, right: Set<string>): number {
  const shared = sharedTokenCount(left, right);
  if (!shared) {
    return 0;
  }

  return shared / Math.max(1, Math.min(left.size, right.size));
}

export function buildCitationGraph(papers: SearchablePaper[], focusPaperId: string): CitationGraph {
  const focus = papers.find((paper) => paper.id === focusPaperId);
  if (!focus) {
    return {
      focusPaperId,
      nodes: [],
      edges: [],
      clusters: [],
      relatedPaperIds: []
    };
  }

  const nodes: CitationGraph["nodes"] = [{
    id: focus.id,
    label: focus.title,
    year: focus.year,
    url: focus.link,
    paperId: focus.id,
    kind: "focus"
  }];
  const edges: CitationGraph["edges"] = [];
  const relatedPaperIds: string[] = [];
  const knownPaperIds = new Set<string>([focus.id]);
  const focusSemanticText = `${focus.title}\n${focus.abstract ?? focus.summary ?? ""}`;
  const focusReferenceText = titleHash(`${focus.rawText ?? ""}\n${focus.citationBibtex ?? ""}`);
  const focusText = `${focusSemanticText}\n${focus.rawText ?? ""}\n${focus.citationBibtex ?? ""}`;
  const focusDois = new Set(extractDoiSet(focusText).map((doi) => doi.toLowerCase()));
  const focusTitleTokens = graphTokenSet(focus.title);
  const focusSemanticTokens = graphTokenSet(focusSemanticText);
  const focusVector = buildGraphFeatureVector(focusSemanticText);
  const directCandidates: Array<{ paper: SearchablePaper; score: number }> = [];
  const relatedCandidates: Array<{ paper: SearchablePaper; score: number }> = [];

  for (const paper of papers) {
    if (paper.id === focus.id) {
      continue;
    }

    const otherSemanticText = `${paper.title}\n${paper.abstract ?? paper.summary ?? ""}`;
    const similarity = cosineSimilarity(
      focusVector,
      buildGraphFeatureVector(otherSemanticText)
    );

    const normalizedOtherTitle = titleHash(paper.title);
    const otherTitleTokens = graphTokenSet(paper.title);
    const otherSemanticTokens = graphTokenSet(otherSemanticText);
    const sharedTitles = sharedTokenCount(focusTitleTokens, otherTitleTokens);
    const sharedSemanticTokens = sharedTokenCount(focusSemanticTokens, otherSemanticTokens);
    const titleOverlap = overlapRatio(focusTitleTokens, otherTitleTokens);
    const semanticOverlap = overlapRatio(focusSemanticTokens, otherSemanticTokens);
    const citedByFocus =
      (paper.doi && focusDois.has(paper.doi.toLowerCase())) ||
      (normalizedOtherTitle && focusReferenceText.includes(normalizedOtherTitle));

    const score =
      (citedByFocus ? 1.05 : 0) +
      similarity * 0.9 +
      titleOverlap * 1.25 +
      semanticOverlap * 0.95 +
      Math.min(sharedTitles, 3) * 0.09 +
      Math.min(sharedSemanticTokens, 6) * 0.05;

    if (citedByFocus) {
      directCandidates.push({ paper, score });
      continue;
    }

    const isStrongSemanticMatch =
      (sharedTitles >= 1 && similarity >= 0.16 && semanticOverlap >= 0.1) ||
      (sharedSemanticTokens >= 3 && similarity >= 0.24) ||
      score >= 0.62;

    if (isStrongSemanticMatch) {
      relatedCandidates.push({ paper, score });
    }
  }

  for (const candidate of directCandidates
    .sort((left, right) => right.score - left.score)
    .slice(0, 8)) {
    const { paper } = candidate;
    nodes.push({
      id: paper.id,
      label: paper.title,
      year: paper.year,
      url: paper.link,
      paperId: paper.id,
      kind: "library"
    });
    edges.push({
      id: `${focus.id}->${paper.id}:cites`,
      source: focus.id,
      target: paper.id,
      relation: "cites"
    });
    knownPaperIds.add(paper.id);
  }

  const sortedRelated = relatedCandidates.sort((left, right) => right.score - left.score);
  const bestRelatedScore = sortedRelated[0]?.score ?? 0;
  const minimumRelatedScore = Math.max(0.66, bestRelatedScore * 0.58);

  for (const candidate of sortedRelated.filter((entry) => entry.score >= minimumRelatedScore).slice(0, 6)) {
    const { paper } = candidate;
    relatedPaperIds.push(paper.id);
    if (!knownPaperIds.has(paper.id)) {
      nodes.push({
        id: paper.id,
        label: paper.title,
        year: paper.year,
        url: paper.link,
        paperId: paper.id,
        kind: "related"
      });
      knownPaperIds.add(paper.id);
    }
    edges.push({
      id: `${focus.id}->${paper.id}:related`,
      source: focus.id,
      target: paper.id,
      relation: "related"
    });
  }

  const externalReferences = extractDoiSet(focusText)
    .filter((doi) => !papers.some((paper) => paper.doi?.toLowerCase() === doi.toLowerCase()))
    .slice(0, 8);

  for (const doi of externalReferences) {
    const nodeId = `doi:${doi.toLowerCase()}`;
    nodes.push({
      id: nodeId,
      label: doi,
      url: `https://doi.org/${doi}`,
      kind: "reference"
    });
    edges.push({
      id: `${focus.id}->${nodeId}:cites`,
      source: focus.id,
      target: nodeId,
      relation: "cites"
    });
  }

  return {
    focusPaperId: focus.id,
    nodes,
    edges,
    clusters: keywordClusters(`${focus.title}\n${focus.abstract ?? focus.summary ?? ""}`),
    relatedPaperIds: relatedPaperIds.slice(0, 8)
  };
}

export function buildRisCitation(paper: DuplicateSearchPaper): string {
  const authors = paper.authors.map((author) => `AU  - ${author}`);
  const lines = [
    "TY  - JOUR",
    ...authors,
    `TI  - ${paper.title}`,
    ...(paper.year ? [`PY  - ${paper.year}`] : []),
    ...(paper.doi ? [`DO  - ${paper.doi}`] : []),
    ...(paper.link ? [`UR  - ${paper.link}`] : []),
    ...(paper.abstract ? [`AB  - ${normalizeWhitespace(paper.abstract)}`] : []),
    ...(paper.publisher ? [`PB  - ${paper.publisher}`] : []),
    ...(paper.catalogue ? [`JO  - ${paper.catalogue}`] : []),
    "ER  -"
  ];

  return lines.join("\n");
}

function noteAliases(folder: string, fileName: string): string[] {
  const bare = fileName.replace(/\.md$/i, "");
  return [
    `${folder}/${bare}`,
    `${folder}/${fileName}`,
    bare,
    fileName
  ].map((value) => value.toLowerCase());
}

function parseWikiTargets(content: string): string[] {
  return Array.from(content.matchAll(/\[\[([^[\]]+)\]\]/g)).map((match) => match[1].trim());
}

function resolveWikiTarget(
  rawTarget: string,
  notes: NoteLinkItem[],
  papers: LinkablePaper[]
): NoteLinkGraph["links"][number] | null {
  const target = rawTarget.trim();
  if (!target) {
    return null;
  }

  const lowered = target.toLowerCase();
  const normalizedTarget = lowered.replace(/^note:/, "").replace(/^paper:/, "").trim();

  if (lowered.startsWith("paper:")) {
    const paper = papers.find((entry) => entry.title.toLowerCase() === normalizedTarget)
      ?? papers.find((entry) => entry.title.toLowerCase().includes(normalizedTarget));
    return paper
      ? {
          id: `paper:${paper.id}`,
          label: paper.title,
          targetType: "paper",
          paperId: paper.id
        }
      : null;
  }

  if (lowered.startsWith("note:")) {
    const note = notes.find((entry) => noteAliases(entry.folder, entry.fileName).includes(normalizedTarget));
    return note
      ? {
          id: `note:${note.folder}/${note.fileName}`,
          label: note.fileName.replace(/\.md$/i, ""),
          targetType: "note",
          folder: note.folder,
          fileName: note.fileName
        }
      : null;
  }

  const note = notes.find((entry) => noteAliases(entry.folder, entry.fileName).includes(lowered));
  if (note) {
    return {
      id: `note:${note.folder}/${note.fileName}`,
      label: note.fileName.replace(/\.md$/i, ""),
      targetType: "note",
      folder: note.folder,
      fileName: note.fileName
    };
  }

  const paper = papers.find((entry) => entry.title.toLowerCase() === lowered)
    ?? papers.find((entry) => entry.title.toLowerCase().includes(lowered));

  return paper
    ? {
        id: `paper:${paper.id}`,
        label: paper.title,
        targetType: "paper",
        paperId: paper.id
      }
    : null;
}

export function buildNoteLinkGraph(
  currentFolder: string,
  currentFileName: string,
  currentContent: string,
  notes: NoteLinkItem[],
  papers: LinkablePaper[]
): NoteLinkGraph {
  const currentId = `${currentFolder}/${currentFileName}`;
  const links = parseWikiTargets(currentContent)
    .map((target) => resolveWikiTarget(target, notes, papers))
    .filter((value): value is NoteLinkGraph["links"][number] => Boolean(value));

  const currentAliases = noteAliases(currentFolder, currentFileName);
  const backlinks = notes
    .filter((note) => `${note.folder}/${note.fileName}` !== currentId)
    .filter((note) => parseWikiTargets(note.content).some((target) => currentAliases.includes(target.toLowerCase())))
    .map((note) => ({
      id: `${note.folder}/${note.fileName}`,
      label: note.fileName.replace(/\.md$/i, ""),
      folder: note.folder,
      fileName: note.fileName
    }));

  return { links, backlinks };
}
