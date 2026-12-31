export type ViewName = "library" | "reader" | "notebooks" | "search" | "discover" | "explorer" | "assistant";

export type LibraryScope =
  | { kind: "all" }
  | { kind: "recent" }
  | { kind: "reading" }
  | { kind: "category"; id: string };

export type ThemePreference = "system" | "light" | "dark";

// 22 colors = two full rows of 11 in the category color picker. Row 1 is bright, row 2 is
// deeper/muted; every color from the earlier 12-color palette is kept so existing categories
// still show as selected.
export const CATEGORY_COLOR_PALETTE = [
  "#e5484d", // red
  "#f76b15", // orange
  "#e2a336", // amber
  "#a8b83a", // lime
  "#46a758", // green
  "#12a594", // teal
  "#0d9fc0", // cyan
  "#3e63dd", // blue
  "#8e4ec6", // violet
  "#d6409f", // pink
  "#8d7a63", // taupe
  "#b02f3a", // crimson
  "#a3542a", // rust
  "#9c7a1b", // ochre
  "#6b7d2a", // olive
  "#2f7d4a", // forest
  "#0f766e", // pine
  "#4f9fd8", // sky
  "#2f3fa8", // indigo
  "#6f42a1", // plum
  "#b0577f", // mauve
  "#94a3b8" // slate
] as const;

export const UNCATEGORIZED_ID = "uncategorized";

export function readLocal<T extends string>(key: string, fallback: T, allowed?: readonly T[]): T {
  try {
    const value = localStorage.getItem(key) as T | null;
    if (value && (!allowed || allowed.includes(value))) return value;
  } catch {
    // Storage unavailable; fall back to default.
  }
  return fallback;
}

export function writeLocal(key: string, value: string): void {
  try {
    localStorage.setItem(key, value);
  } catch {
    // Ignore: preference simply won't persist.
  }
}
