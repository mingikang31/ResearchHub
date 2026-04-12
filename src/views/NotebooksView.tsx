import ReactMarkdown from "react-markdown";
import remarkGfm from "remark-gfm";
import remarkMath from "remark-math";
import rehypeKatex from "rehype-katex";
import { IconPlus, IconEdit, IconTrash, IconFolder, IconFile } from "../components/icons";

type NotebooksViewProps = {
  noteFolders: string[];
  selectedFolder: string;
  noteFiles: string[];
  noteFilesLoading: boolean;
  selectedNote: string;
  noteContent: string;
  onSelectFolder: (folder: string) => void;
  onCreateFolder: () => void;
  onRenameFolder: (name: string) => void;
  onDeleteFolder: (name: string) => void;
  onSelectNote: (file: string) => void;
  onCreateNote: () => void;
  onRenameNote: (file: string) => void;
  onDeleteNote: (file: string) => void;
  onNoteChange: (content: string) => void;
  onSaveNow: () => void;
};

export function NotebooksView({
  noteFolders,
  selectedFolder,
  noteFiles,
  noteFilesLoading,
  selectedNote,
  noteContent,
  onSelectFolder,
  onCreateFolder,
  onRenameFolder,
  onDeleteFolder,
  onSelectNote,
  onCreateNote,
  onRenameNote,
  onDeleteNote,
  onNoteChange,
  onSaveNow,
}: NotebooksViewProps) {
  return (
    <div className="notebooks-view">
      {/* ── Sidebar panel ─────────────────────────────────────────── */}
      <div className="notebooks-sidebar">
        {/* Folders */}
        <div className="nb-section-header">
          <span>Folders</span>
          <button
            className="btn-section-action"
            onClick={onCreateFolder}
            title="New folder"
            aria-label="New folder"
          >
            <IconPlus size={12} />
          </button>
        </div>

        <div className="folder-list">
          {noteFolders.length === 0 && (
            <p className="nb-empty-hint">No folders yet</p>
          )}
          {noteFolders.map((folder) => (
            <div
              key={folder}
              className={`folder-item ${selectedFolder === folder ? "active" : ""}`}
              onClick={() => onSelectFolder(folder)}
              role="button"
              tabIndex={0}
              onKeyDown={(e) => e.key === "Enter" && onSelectFolder(folder)}
            >
              <IconFolder size={13} className="item-icon" />
              <span className="folder-name">{folder}</span>
              <div className="item-actions">
                <button
                  className="btn-item-action"
                  onClick={(e) => { e.stopPropagation(); void onRenameFolder(folder); }}
                  title="Rename"
                  aria-label="Rename folder"
                >
                  <IconEdit size={11} />
                </button>
                <button
                  className="btn-item-action btn-item-delete"
                  onClick={(e) => { e.stopPropagation(); void onDeleteFolder(folder); }}
                  title="Delete"
                  aria-label="Delete folder"
                >
                  <IconTrash size={11} />
                </button>
              </div>
            </div>
          ))}
        </div>

        {/* Notes inside selected folder */}
        {selectedFolder && (
          <>
            <div className="nb-section-header" style={{ marginTop: 20 }}>
              <span>Notes</span>
              <button
                className="btn-section-action"
                onClick={onCreateNote}
                title="New note"
                aria-label="New note"
              >
                <IconPlus size={12} />
              </button>
            </div>

            <div className="file-list">
              {noteFilesLoading && <p className="nb-empty-hint">Loading…</p>}
              {!noteFilesLoading && noteFiles.length === 0 && (
                <p className="nb-empty-hint">No notes yet</p>
              )}
              {noteFiles.map((file) => (
                <div
                  key={file}
                  className={`file-item ${selectedNote === file ? "active" : ""}`}
                  onClick={() => onSelectNote(file)}
                  role="button"
                  tabIndex={0}
                  onKeyDown={(e) => e.key === "Enter" && onSelectNote(file)}
                >
                  <IconFile size={13} className="item-icon" />
                  <span className="file-name">{file.replace(/\.md$/, "")}</span>
                  <div className="item-actions">
                    <button
                      className="btn-item-action"
                      onClick={(e) => { e.stopPropagation(); void onRenameNote(file); }}
                      title="Rename"
                      aria-label="Rename note"
                    >
                      <IconEdit size={11} />
                    </button>
                    <button
                      className="btn-item-action btn-item-delete"
                      onClick={(e) => { e.stopPropagation(); void onDeleteNote(file); }}
                      title="Delete"
                      aria-label="Delete note"
                    >
                      <IconTrash size={11} />
                    </button>
                  </div>
                </div>
              ))}
            </div>
          </>
        )}
      </div>

      {/* ── Editor + Preview ──────────────────────────────────────── */}
      {selectedFolder && selectedNote ? (
        <div className="note-editor">
          <div className="editor-header">
            <h2 className="editor-title">{selectedNote.replace(/\.md$/, "")}</h2>
            <div className="editor-header-actions">
              <span className="auto-save-badge">Auto-saves</span>
              <button className="btn-secondary btn-sm" onClick={onSaveNow}>
                Save now
              </button>
            </div>
          </div>
          <div className="editor-grid">
            <div className="editor-pane">
              <textarea
                value={noteContent}
                onChange={(e) => onNoteChange(e.target.value)}
                placeholder="Write your notes in Markdown…"
                spellCheck
                aria-label="Note editor"
              />
            </div>
            <div className="preview-pane">
              <div className="markdown-preview">
                <ReactMarkdown
                  remarkPlugins={[remarkGfm, remarkMath]}
                  rehypePlugins={[rehypeKatex]}
                >
                  {noteContent}
                </ReactMarkdown>
              </div>
            </div>
          </div>
        </div>
      ) : (
        <div className="nb-empty-state">
          <div className="nb-empty-state-content">
            <div className="nb-empty-icon">
              <svg width="48" height="48" viewBox="0 0 48 48" fill="none" aria-hidden>
                <rect x="8" y="6" width="26" height="34" rx="3" stroke="#d1d5db" strokeWidth="2" />
                <path d="M15 15h18M15 21h14M15 27h10" stroke="#d1d5db" strokeWidth="2" strokeLinecap="round" />
              </svg>
            </div>
            <p className="nb-empty-title">Your Notebooks</p>
            <p className="nb-empty-sub">Create a folder and note to start writing.</p>
            {noteFolders.length === 0 && (
              <button className="btn-primary" onClick={onCreateFolder}>
                New Folder
              </button>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
