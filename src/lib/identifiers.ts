// Parse pasted lists of paper links/IDs for the "Paste a list" import.
// Mirrors the main process's normalizeImportIdentifier closely enough to preview what
// will be imported; the main process remains the source of truth.

import type { PaperRecord } from "../types";

export type IdentifierKind = "arxiv" | "doi" | "pubmed" | "pmc" | "biorxiv" | "medrxiv" | "pdf" | "url";

export type ParsedEntry = {
  /** The cleaned text sent to the importer. */
  value: string;
  /** What the user pasted on that line. */
  raw: string;
  kind: IdentifierKind | null;
  /** Short display form, e.g. "1706.03762" or "10.1002/hbm.70313". */
  label: string;
  /** Lower-cased identity used to spot repeats and papers already in the library. */
  key: string;
  status: "ready" | "duplicate" | "in-library" | "unrecognized";
};

export const KIND_LABEL: Record<IdentifierKind, string> = {
  arxiv: "arXiv",
  doi: "DOI",
  pubmed: "PubMed",
  pmc: "PMC",
  biorxiv: "bioRxiv",
  medrxiv: "medRxiv",
  pdf: "PDF",
  url: "Link"
};

const ARXIV_ID = /^((?:[a-z.-]+\/\d{7})|(?:\d{4}\.\d{4,5}))(?:v\d+)?$/i;

function arxivIdFrom(text: string): string | undefined {
  const fromUrl =
    text.match(/(?:alpha)?arxiv\.org\/(?:abs|pdf|html|overview)\/([^?#\s]+)/i)?.[1] ??
    text.match(/huggingface\.co\/papers\/([^?#/\s]+)/i)?.[1] ??
    text.match(/^arxiv:\s*(\S+)$/i)?.[1] ??
    text.match(/10\.48550\/arxiv\.(\S+)$/i)?.[1] ??
    text;
  const candidate = fromUrl.replace(/\/+$/, "").replace(/\.pdf$/i, "");
  return candidate.match(ARXIV_ID)?.[1];
}

/** Strip list decoration people paste along with links: bullets, numbering, quotes, markdown. */
function cleanLine(line: string): string {
  let text = line.trim();
  const markdownLink = text.match(/\[[^\]]*\]\((\S+?)\)/);
  if (markdownLink) text = markdownLink[1];
  text = text
    .replace(/^(?:[-*•‣◦·>]+|\(?\d{1,3}[.)\]:]|\[\d{1,3}\])\s+/, "")
    .replace(/^["'“”‘’<(\[]+/, "")
    .replace(/["'“”‘’>)\].,;:]+$/, "")
    .trim();
  return text;
}

function classify(text: string): { kind: IdentifierKind; value: string; label: string; key: string } | null {
  const arxivId = arxivIdFrom(text);
  if (arxivId) return { kind: "arxiv", value: arxivId, label: arxivId, key: `arxiv:${arxivId.toLowerCase()}` };

  const pmid = text.match(/(?:pubmed\.ncbi\.nlm\.nih\.gov\/|PMID:?\s*)(\d+)/i)?.[1] ?? text.match(/^(\d{7,8})$/)?.[1];
  if (pmid) return { kind: "pubmed", value: `PMID:${pmid}`, label: `PMID ${pmid}`, key: `pmid:${pmid}` };

  const pmc = text.match(/\bPMC:?\s*(\d+)/i)?.[1];
  if (pmc) {
    const id = `PMC${pmc}`;
    return { kind: "pmc", value: id, label: id, key: `pmc:${id.toLowerCase()}` };
  }

  const preprint = text.match(/(bio|med)rxiv\.org\/content\/(?:early\/)?(?:\d{4}\/\d{2}\/\d{2}\/)?(10\.\d{4,9}\/[^\s?#]+?)(?:v\d+)?(?:\.full(?:\.pdf)?)?(?:[?#].*)?$/i);
  if (preprint) {
    const kind = preprint[1].toLowerCase() === "bio" ? "biorxiv" : "medrxiv";
    return { kind, value: text, label: preprint[2], key: `doi:${preprint[2].toLowerCase()}` };
  }

  const doi =
    text.match(/doi\.org\/(10\.\d{4,9}\/\S+)$/i)?.[1] ?? text.match(/^(?:doi:\s*)?(10\.\d{4,9}\/\S+)$/i)?.[1];
  if (doi) {
    const clean = decodeURIComponent(doi);
    return { kind: "doi", value: clean, label: clean, key: `doi:${clean.toLowerCase()}` };
  }

  if (/^https?:\/\/\S+\.pdf(?:[?#]\S*)?$/i.test(text)) {
    return { kind: "pdf", value: text, label: text.replace(/^https?:\/\//, ""), key: `url:${text.toLowerCase()}` };
  }

  if (/^https?:\/\/\S+$/i.test(text)) {
    return { kind: "url", value: text, label: text.replace(/^https?:\/\//, ""), key: `url:${text.toLowerCase()}` };
  }

  // Bare "arxiv.org/abs/…" or "doi.org/…" without a scheme.
  if (/^(?:www\.)?[a-z0-9-]+(?:\.[a-z0-9-]+)+\/\S+$/i.test(text)) return classify(`https://${text}`);

  return null;
}

/** Identity keys for papers already in the library (DOIs and arXiv IDs). */
export function libraryKeys(papers: PaperRecord[]): Set<string> {
  const keys = new Set<string>();
  for (const paper of papers) {
    if (paper.doi) {
      keys.add(`doi:${paper.doi.toLowerCase()}`);
      const arxivFromDoi = paper.doi.match(/10\.48550\/arxiv\.(.+)$/i)?.[1];
      if (arxivFromDoi) keys.add(`arxiv:${arxivFromDoi.toLowerCase()}`);
    }
    for (const url of [paper.link, paper.externalUrl, paper.externalPdfUrl]) {
      const arxivId = url ? arxivIdFrom(url) : undefined;
      if (arxivId) keys.add(`arxiv:${arxivId.toLowerCase()}`);
      const pmid = url?.match(/pubmed\.ncbi\.nlm\.nih\.gov\/(\d+)/)?.[1];
      if (pmid) keys.add(`pmid:${pmid}`);
    }
  }
  return keys;
}

/** Split pasted text into entries: one per line, or several per line when separated by spaces/commas. */
export function parseIdentifierList(text: string, existing: Set<string> = new Set()): ParsedEntry[] {
  const seen = new Set<string>();
  const entries: ParsedEntry[] = [];
  for (const rawLine of text.split(/\r?\n/)) {
    const line = rawLine.trim();
    if (!line) continue;
    const tokens = line.split(/[\s,;]+/).map(cleanLine).filter(Boolean);
    const parts = tokens.length > 1 && tokens.every((token) => classify(token)) ? tokens : [cleanLine(line)];
    for (const part of parts) {
      if (!part) continue;
      const parsed = classify(part);
      if (!parsed) {
        entries.push({ value: part, raw: rawLine.trim(), kind: null, label: part, key: `raw:${part}`, status: "unrecognized" });
        continue;
      }
      const status = seen.has(parsed.key) ? "duplicate" : existing.has(parsed.key) ? "in-library" : "ready";
      seen.add(parsed.key);
      entries.push({ ...parsed, raw: rawLine.trim(), status });
    }
  }
  return entries;
}
