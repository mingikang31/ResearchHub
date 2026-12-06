// Text cleanup shared by imports and Discover.
// Publisher metadata (Crossref, PubMed, OpenAlex) often carries JATS/HTML markup inside
// titles and abstracts, e.g. "Diffusion <scp>MRI</scp>" or "<jats:p>…</jats:p>".

const NAMED_ENTITIES: Record<string, string> = {
  amp: "&",
  lt: "<",
  gt: ">",
  quot: "\"",
  apos: "'",
  nbsp: " ",
  ndash: "–",
  mdash: "—",
  hellip: "…",
  lsquo: "‘",
  rsquo: "’",
  ldquo: "“",
  rdquo: "”",
  times: "×",
  minus: "−",
  plusmn: "±",
  deg: "°",
  micro: "µ",
  alpha: "α",
  beta: "β",
  gamma: "γ",
  delta: "δ",
  lambda: "λ",
  mu: "μ",
  sigma: "σ"
};

export function decodeEntities(value: string): string {
  return value
    .replace(/<!\[CDATA\[([\s\S]*?)\]\]>/g, "$1")
    .replace(/&#x([0-9a-f]+);/gi, (_match, hex: string) => safeCodePoint(Number.parseInt(hex, 16)))
    .replace(/&#(\d+);/g, (_match, dec: string) => safeCodePoint(Number(dec)))
    .replace(/&([a-z]+);/gi, (match, name: string) => NAMED_ENTITIES[name.toLowerCase()] ?? match);
}

function safeCodePoint(code: number): string {
  try {
    return Number.isFinite(code) && code > 0 ? String.fromCodePoint(code) : "";
  } catch {
    return "";
  }
}

// Tags that separate blocks of text get a space; inline tags (scp, i, sub, sup…) vanish so
// "H<sub>2</sub>O" stays "H2O".
const BLOCK_TAG = /^(p|div|br|li|ul|ol|sec|title|label|caption|table|tr|td|th|h[1-6]|list-item|list|abstract|disp-formula)$/i;
const TAG = /<\/?([a-zA-Z][\w:.-]*)(?:\s[^<>]*)?\/?>/g;

/** Strip markup and entities from a title or abstract. Plain text passes through unchanged. */
export function cleanMarkup(value: string | undefined | null, options: { keepParagraphs?: boolean } = {}): string {
  if (!value) return "";
  let text = value.replace(/<!\[CDATA\[([\s\S]*?)\]\]>/g, "$1");
  // Crossref abstracts often open with a "<jats:title>Abstract</jats:title>" heading.
  text = text.replace(/^\s*<(?:jats:)?title[^>]*>\s*(?:abstract|summary)\s*<\/(?:jats:)?title>/i, "");
  // Entity-escaped markup ("&lt;i&gt;") is decoded first so it is stripped too.
  if (/&lt;\/?[a-zA-Z]/.test(text)) text = text.replace(/&lt;(\/?[a-zA-Z][^&]*?)&gt;/g, "<$1>");
  text = text.replace(TAG, (_match, name: string) => {
    const local = name.replace(/^[\w.-]+:/, "");
    if (/^(p|sec|br)$/i.test(local) && options.keepParagraphs) return "\n\n";
    return BLOCK_TAG.test(local) ? " " : "";
  });
  text = decodeEntities(text);
  if (options.keepParagraphs) {
    return text
      .split(/\n{2,}/)
      .map((paragraph) => paragraph.replace(/\s+/g, " ").trim())
      .filter(Boolean)
      .join("\n\n");
  }
  return text.replace(/\s+/g, " ").trim();
}

/** True when a string still contains tag-like markup or HTML entities ("&#x2009;", "&amp;"). */
export function hasMarkup(value: string | undefined | null): boolean {
  return !!value && (/<\/?[a-zA-Z][\w:.-]*(?:\s[^<>]*)?\/?>/.test(value) || /&(?:#x?[0-9a-f]+|[a-z]{2,8});/i.test(value));
}
