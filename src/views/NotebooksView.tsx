import { useEffect, useMemo, useState } from "react";
import type { NoteLinkGraph } from "../types";
import { readLocal, writeLocal } from "../lib/view";
import { stripMd } from "../lib/format";
import { compareAlphabetical } from "../sorting";
import { Markdown } from "../components/Markdown";
import { EmptyState, Segmented } from "../components/ui";
import {
  IconChevronDown,
  IconChevronRight,
  IconColumns,
  IconEdit,
  IconEye,
  IconFile,
  IconFolder,
  IconFolderPlus,
  IconNotebook,
  IconPen,
  IconPlus,
  IconTrash
} from "../components/icons";

type EditorMode = "write" | "split" | "preview";
export type SaveState = "saved" | "dirty" | "saving";

type NotebooksViewProps = {
  folders: string[];
  noteRefs: Array<{ folder: string; fileName: string }>;
  selectedFolder: string;
  selectedNote: string;
  content: string;
  renderedContent: string;
  saveState: SaveState;
  linkGraph: NoteLinkGraph;
  onSelectNote: (folder: string, fileName: string) => void;
  onCreateFolder: () => void;
  onRenameFolder: (folder: string) => void;
  onDeleteFolder: (folder: string) => void;
  onCreateNote: (folder: string) => void;
  onRenameNote: (folder: string, fileName: string) => void;
  onDeleteNote: (folder: string, fileName: string) => void;
  onChange: (content: string) => void;
  onSaveNow: () => void;
  onOpenPaper: (paperId: string) => void;
  onOpenNote: (folder: string, fileName: string) => void;
  onOpenExternal: (url: string) => void;
};

export function NotebooksView(props: NotebooksViewProps) {
  const { folders, noteRefs, selectedFolder, selectedNote, saveState, linkGraph } = props;
  const [mode, setMode] = useState<EditorMode>(() => readLocal<EditorMode>("rh-editor-mode", "split", ["write", "split", "preview"]));
  const [collapsed, setCollapsed] = useState<Set<string>>(new Set());

  useEffect(() => writeLocal("rh-editor-mode", mode), [mode]);

  // Make sure the folder holding the open note is visible.
  useEffect(() => {
    if (!selectedFolder) return;
    setCollapsed((current) => {
      if (!current.has(selectedFolder)) return current;
      const next = new Set(current);
      next.delete(selectedFolder);
      return next;
    });
  }, [selectedFolder]);

  const notesByFolder = useMemo(() => {
    const map = new Map<string, string[]>();
    for (const folder of folders) map.set(folder, []);
    for (const ref of noteRefs) map.get(ref.folder)?.push(ref.fileName);
    for (const list of map.values()) list.sort((a, b) => compareAlphabetical(a, b));
    return map;
  }, [folders, noteRefs]);

  const toggleFolder = (folder: string) =>
    setCollapsed((current) => {
      const next = new Set(current);
      if (next.has(folder)) next.delete(folder);
      else next.add(folder);
      return next;
    });

  const hasNote = Boolean(selectedFolder && selectedNote);

  return (
    <div className="notes-layout">
      <aside className="notes-tree">
        <div className="notes-tree-head">
          <span>Notebooks</span>
          <button className="icon-btn" onClick={props.onCreateFolder} title="New notebook" aria-label="New notebook">
            <IconFolderPlus size={15} />
          </button>
        </div>
        <div className="notes-tree-body">
          {folders.length === 0 && (
            <p className="subtle" style={{ padding: "6px 10px", fontSize: 12.5 }}>
              No notebooks yet.
            </p>
          )}
          {folders.map((folder) => {
            const files = notesByFolder.get(folder) ?? [];
            const open = !collapsed.has(folder);
            return (
              <div key={folder}>
                <div role="button" tabIndex={0} className="tree-row" onClick={() => toggleFolder(folder)} onKeyDown={(event) => event.key === "Enter" && toggleFolder(folder)}>
                  {open ? <IconChevronDown size={12} /> : <IconChevronRight size={12} />}
                  <IconFolder size={15} />
                  <span className="label">{folder}</span>
                  <span className="count">{files.length}</span>
                  <span className="row-actions" onClick={(event) => event.stopPropagation()}>
                    <button className="icon-btn sm" title="New note" aria-label={`New note in ${folder}`} onClick={() => props.onCreateNote(folder)}>
                      <IconPlus size={13} />
                    </button>
                    <button className="icon-btn sm" title="Rename notebook" aria-label={`Rename ${folder}`} onClick={() => props.onRenameFolder(folder)}>
                      <IconEdit size={13} />
                    </button>
                    <button className="icon-btn sm" title="Delete notebook" aria-label={`Delete ${folder}`} onClick={() => props.onDeleteFolder(folder)}>
                      <IconTrash size={13} />
                    </button>
                  </span>
                </div>
                {open &&
                  files.map((fileName) => (
                    <div
                      key={fileName}
                      role="button"
                      tabIndex={0}
                      className={`tree-row note ${folder === selectedFolder && fileName === selectedNote ? "active" : ""}`}
                      onClick={() => props.onSelectNote(folder, fileName)}
                      onKeyDown={(event) => event.key === "Enter" && props.onSelectNote(folder, fileName)}
                    >
                      <IconFile size={14} />
                      <span className="label">{stripMd(fileName)}</span>
                      <span className="row-actions" onClick={(event) => event.stopPropagation()}>
                        <button className="icon-btn sm" title="Rename note" aria-label={`Rename ${fileName}`} onClick={() => props.onRenameNote(folder, fileName)}>
                          <IconEdit size={13} />
                        </button>
                        <button className="icon-btn sm" title="Delete note" aria-label={`Delete ${fileName}`} onClick={() => props.onDeleteNote(folder, fileName)}>
                          <IconTrash size={13} />
                        </button>
                      </span>
                    </div>
                  ))}
                {open && files.length === 0 && (
                  <button className="tree-row note subtle" onClick={() => props.onCreateNote(folder)}>
                    <IconPlus size={13} />
                    <span className="label">New note</span>
                  </button>
                )}
              </div>
            );
          })}
        </div>
      </aside>

      {hasNote ? (
        <section className="editor">
          <div className="editor-toolbar">
            <div className="title">
              <span>{selectedFolder}</span>
              <h2>{stripMd(selectedNote)}</h2>
            </div>
            <span className={`save-state ${saveState === "saved" ? "" : "dirty"}`} title="Notes save automatically">
              <span className="dot" />
              {saveState === "saved" ? "Saved" : saveState === "saving" ? "Saving…" : "Edited"}
            </span>
            <Segmented<EditorMode>
              size="sm"
              value={mode}
              onChange={setMode}
              options={[
                { value: "write", label: <IconPen size={13} />, title: "Write" },
                { value: "split", label: <IconColumns size={13} />, title: "Split" },
                { value: "preview", label: <IconEye size={13} />, title: "Preview" }
              ]}
            />
            <button className="btn btn-secondary btn-sm" onClick={props.onSaveNow} disabled={saveState === "saved"} title="Save now (⌘S)">
              Save
            </button>
          </div>

          <div className={`editor-body ${mode}`}>
            {mode !== "preview" && (
              <textarea
                className="md-input"
                value={props.content}
                onChange={(event) => props.onChange(event.target.value)}
                placeholder="Write in Markdown…"
                spellCheck
              />
            )}
            {mode !== "write" && (
              <div className="editor-preview">
                <Markdown onOpenPaper={props.onOpenPaper} onOpenNote={props.onOpenNote} onOpenExternal={props.onOpenExternal}>
                  {props.renderedContent}
                </Markdown>
                {(linkGraph.links.length > 0 || linkGraph.backlinks.length > 0) && (
                  <div className="link-panel">
                    {linkGraph.links.length > 0 && (
                      <div>
                        <h4>Links</h4>
                        <div className="chip-row">
                          {linkGraph.links.map((link) => (
                            <button
                              key={link.id}
                              className="chip chip-sm"
                              onClick={() => {
                                if (link.targetType === "paper" && link.paperId) props.onOpenPaper(link.paperId);
                                else if (link.folder && link.fileName) props.onOpenNote(link.folder, link.fileName);
                              }}
                            >
                              {link.targetType === "paper" ? <IconFile size={12} /> : <IconNotebook size={12} />}
                              {link.label}
                            </button>
                          ))}
                        </div>
                      </div>
                    )}
                    {linkGraph.backlinks.length > 0 && (
                      <div>
                        <h4>Backlinks</h4>
                        <div className="chip-row">
                          {linkGraph.backlinks.map((link) => (
                            <button key={link.id} className="chip chip-sm" onClick={() => props.onOpenNote(link.folder, link.fileName)}>
                              <IconNotebook size={12} />
                              {link.label}
                            </button>
                          ))}
                        </div>
                      </div>
                    )}
                  </div>
                )}
              </div>
            )}
          </div>

          <div className="editor-footer">
            <span>
              Link with <code>[[Note name]]</code> or <code>[[paper:Title]]</code>
            </span>
            <span>
              Embed a paper card with <code>{"{{paper:Title}}"}</code>
            </span>
            <span>
              Math with <code>$x^2$</code>
            </span>
          </div>
        </section>
      ) : (
        <div className="editor fill-center" style={{ background: "var(--bg)" }}>
          <EmptyState
            icon={<IconNotebook size={22} />}
            title={folders.length ? "Pick a note" : "Start a notebook"}
            action={
              folders.length ? (
                selectedFolder ? (
                  <button className="btn btn-primary" onClick={() => props.onCreateNote(selectedFolder)}>
                    <IconPlus size={14} /> New note in {selectedFolder}
                  </button>
                ) : undefined
              ) : (
                <button className="btn btn-primary" onClick={props.onCreateFolder}>
                  <IconFolderPlus size={14} /> New notebook
                </button>
              )
            }
          >
            Notes are Markdown files on your Mac. Link papers and other notes with [[double brackets]] to build a web of ideas.
          </EmptyState>
        </div>
      )}
    </div>
  );
}
