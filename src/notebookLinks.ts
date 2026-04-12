import type { PaperRecord } from "./types";

type NoteRef = {
  folder: string;
  fileName: string;
};

function noteAliases(note: NoteRef): string[] {
  const bare = note.fileName.replace(/\.md$/i, "");
  return [
    `${note.folder}/${note.fileName}`.toLowerCase(),
    `${note.folder}/${bare}`.toLowerCase(),
    note.fileName.toLowerCase(),
    bare.toLowerCase()
  ];
}

function resolvePaper(target: string, papers: PaperRecord[]): PaperRecord | null {
  const lowered = target.toLowerCase();
  return papers.find((paper) => paper.title.toLowerCase() === lowered)
    ?? papers.find((paper) => paper.title.toLowerCase().includes(lowered))
    ?? null;
}

function resolveNote(target: string, notes: NoteRef[]): NoteRef | null {
  const lowered = target.toLowerCase();
  return notes.find((note) => noteAliases(note).includes(lowered)) ?? null;
}

export function renderNotebookContent(
  content: string,
  papers: PaperRecord[],
  notes: NoteRef[]
): string {
  const withEmbeds = content.replace(/\{\{paper:([^}]+)\}\}/gi, (_match, rawTarget: string) => {
    const paper = resolvePaper(rawTarget.trim(), papers);
    if (!paper) {
      return `> Missing paper embed: ${rawTarget.trim()}`;
    }

    const linkTarget = `rh://paper/${paper.id}`;
    const lines = [
      `> Paper: [**${paper.title}**](${linkTarget})`,
      `> Authors: ${paper.authors.join(", ") || "Unknown authors"}`,
      `> Year: ${paper.year ?? "N/A"}`,
      ...(paper.doi ? [`> DOI: ${paper.doi}`] : []),
      ...(paper.link ? [`> External: ${paper.link}`] : []),
      ...(paper.abstract ? [`> Abstract: ${paper.abstract.slice(0, 220)}${paper.abstract.length > 220 ? "..." : ""}`] : [])
    ];
    return lines.join("\n");
  });

  return withEmbeds.replace(/\[\[([^[\]]+)\]\]/g, (_match, rawTarget: string) => {
    const target = rawTarget.trim();
    const lowered = target.toLowerCase();

    if (lowered.startsWith("paper:")) {
      const paper = resolvePaper(target.slice(6).trim(), papers);
      return paper ? `[${paper.title}](rh://paper/${paper.id})` : `**[[${target}]]**`;
    }

    if (lowered.startsWith("note:")) {
      const note = resolveNote(target.slice(5).trim(), notes);
      return note
        ? `[${note.fileName.replace(/\.md$/i, "")}](rh://note/${encodeURIComponent(note.folder)}/${encodeURIComponent(note.fileName)})`
        : `**[[${target}]]**`;
    }

    const note = resolveNote(target, notes);
    if (note) {
      return `[${note.fileName.replace(/\.md$/i, "")}](rh://note/${encodeURIComponent(note.folder)}/${encodeURIComponent(note.fileName)})`;
    }

    const paper = resolvePaper(target, papers);
    if (paper) {
      return `[${paper.title}](rh://paper/${paper.id})`;
    }

    return `**[[${target}]]**`;
  });
}
