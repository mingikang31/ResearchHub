export type ViewName = "library" | "reader" | "notebooks" | "search" | "discover" | "explorer" | "assistant";

export type LibraryScope =
  | { kind: "all" }
  | { kind: "recent" }
  | { kind: "reading" }
  | { kind: "category"; id: string };

export type ThemePreference = "system" | "light" | "dark";

export const CATEGORY_COLOR_PALETTE = [
  "#e5484d",
  "#f76b15",
  "#e2a336",
  "#a8b83a",
  "#46a758",
  "#12a594",
  "#0d9fc0",
  "#3e63dd",
  "#8e4ec6",
  "#d6409f",
  "#8d7a63",
  "#94a3b8"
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
