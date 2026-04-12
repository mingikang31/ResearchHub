import type { Category, PaperRecord } from "./types";

const textCollator = new Intl.Collator(undefined, {
  numeric: true,
  sensitivity: "base"
});

function normalizeValue(value?: string | null): string {
  return value?.trim() ?? "";
}

export function compareAlphabetical(left?: string | null, right?: string | null): number {
  return textCollator.compare(normalizeValue(left), normalizeValue(right));
}

export function sortStringsAlphabetically(values: string[]): string[] {
  return [...values].sort((left, right) => compareAlphabetical(left, right));
}

export function comparePapersAlphabetically(left: PaperRecord, right: PaperRecord): number {
  return (
    compareAlphabetical(left.title, right.title) ||
    compareAlphabetical(left.authors.join(", "), right.authors.join(", ")) ||
    (left.year ?? 0) - (right.year ?? 0)
  );
}

export function sortPapersAlphabetically(papers: PaperRecord[]): PaperRecord[] {
  return [...papers].sort(comparePapersAlphabetically);
}

export function compareCategoriesForDisplay(left: Category, right: Category): number {
  const leftIsUncategorized = left.id === "uncategorized";
  const rightIsUncategorized = right.id === "uncategorized";

  if (leftIsUncategorized !== rightIsUncategorized) {
    return leftIsUncategorized ? -1 : 1;
  }

  return compareAlphabetical(left.name, right.name);
}

export function sortCategoriesForDisplay(categories: Category[]): Category[] {
  return [...categories].sort(compareCategoriesForDisplay);
}
