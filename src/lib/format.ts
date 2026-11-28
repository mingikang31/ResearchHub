import type { PaperRecord } from "../types";

export function formatAuthors(authors: string[], max = 3): string {
  if (!authors.length) return "Unknown authors";
  if (authors.length <= max) return authors.join(", ");
  return `${authors.slice(0, max).join(", ")} et al.`;
}

export function formatPaperSubtitle(paper: PaperRecord): string {
  const byline = formatAuthors(paper.authors);
  return paper.year ? `${byline} · ${paper.year}` : byline;
}

export function formatReadingTime(seconds: number): string {
  if (!seconds || seconds < 60) return seconds > 0 ? `${seconds}s` : "0m";
  const minutes = Math.floor(seconds / 60);
  if (minutes < 60) return `${minutes}m`;
  const hours = Math.floor(minutes / 60);
  return `${hours}h ${minutes % 60}m`;
}

export function formatDate(iso?: string): string {
  if (!iso) return "—";
  return new Date(iso).toLocaleDateString("en-US", { month: "short", day: "numeric", year: "numeric" });
}

export function formatDateTime(iso?: string): string {
  if (!iso) return "—";
  return new Date(iso).toLocaleString("en-US", {
    month: "long",
    day: "numeric",
    year: "numeric",
    hour: "numeric",
    minute: "2-digit"
  });
}

export function formatRelative(iso?: string): string {
  if (!iso) return "Never";
  const diff = Date.now() - new Date(iso).getTime();
  const minutes = Math.round(diff / 60000);
  if (minutes < 1) return "Just now";
  if (minutes < 60) return `${minutes}m ago`;
  const hours = Math.round(minutes / 60);
  if (hours < 24) return `${hours}h ago`;
  const days = Math.round(hours / 24);
  if (days < 7) return `${days}d ago`;
  return formatDate(iso);
}

export function parseAuthorsInput(input: string): string[] {
  return input
    .split(/[\n,;]/)
    .map((author) => author.trim())
    .filter((author) => author.length > 0)
    .slice(0, 20);
}

/** Returns undefined for empty input and NaN for invalid input. */
export function parseYearInput(input: string): number | undefined {
  const trimmed = input.trim();
  if (!trimmed) return undefined;
  if (!/^\d{4}$/.test(trimmed)) return Number.NaN;
  const year = Number(trimmed);
  if (year < 1900 || year > new Date().getFullYear() + 1) return Number.NaN;
  return year;
}

/** Mirrors the main process's sanitizeSegment so note file names can be predicted. */
export function toNoteFileName(title: string): string {
  const cleaned = title.trim().replace(/[\\/:*?"<>|]/g, "-").replace(/\s+/g, " ");
  return `${(cleaned || "Untitled").replace(/\.md$/i, "")}.md`;
}

export function stripMd(fileName: string): string {
  return fileName.replace(/\.md$/i, "");
}

export function pluralize(count: number, singular: string, plural = `${singular}s`): string {
  return `${count} ${count === 1 ? singular : plural}`;
}
