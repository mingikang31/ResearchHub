import ReactMarkdown from "react-markdown";
import remarkGfm from "remark-gfm";
import { Spinner } from "../Spinner";
import { IconSparkle, IconSettings } from "../components/icons";
import type { AIAnswer, AIProvider, PaperRecord } from "../types";
import { formatPaperSubtitle } from "../components/PaperCard";

const AI_PROVIDER_OPTIONS: Array<{ id: AIProvider; label: string; defaultModel: string }> = [
  { id: "openai",    label: "OpenAI ChatGPT",    defaultModel: "gpt-4o-mini" },
  { id: "anthropic", label: "Anthropic Claude",  defaultModel: "claude-3-5-sonnet-latest" },
  { id: "gemini",    label: "Google Gemini",     defaultModel: "gemini-2.0-flash" },
  { id: "xai",       label: "xAI Grok",          defaultModel: "grok-2-latest" },
  { id: "deepseek",  label: "DeepSeek",          defaultModel: "deepseek-chat" },
];

const QUICK_QUESTIONS = [
  ["Summarize the key findings in a short paragraph", "Summarize"],
  ["What is the main research question or hypothesis?", "Research Q."],
  ["What is the highlight contribution?", "Contribution"],
  ["Explain the methodology used in this paper", "Methodology"],
  ["What are the limitations of this study?", "Limitations"],
  ["What are the practical applications?", "Applications"],
] as const;

type AIViewProps = {
  papers: PaperRecord[];
  aiContextPapers: PaperRecord[];
  aiSelectedPaper: PaperRecord | null;
  aiSelectedPaperId: string | null;
  setAiSelectedPaperId: (id: string) => void;
  aiPaperSearchQuery: string;
  setAiPaperSearchQuery: (q: string) => void;
  aiQuestion: string;
  setAiQuestion: (q: string) => void;
  aiAnswer: AIAnswer | null;
  aiHistory: AIAnswer[];
  aiProvider: AIProvider;
  aiModel: string;
  busy: boolean;
  onRunAI: () => void;
  onOpenAISettings: () => void;
};

export function AIView({
  papers,
  aiContextPapers,
  aiSelectedPaper,
  aiSelectedPaperId,
  setAiSelectedPaperId,
  aiPaperSearchQuery,
  setAiPaperSearchQuery,
  aiQuestion,
  setAiQuestion,
  aiAnswer,
  aiHistory,
  aiProvider,
  aiModel,
  busy,
  onRunAI,
  onOpenAISettings,
}: AIViewProps) {
  const providerLabel = AI_PROVIDER_OPTIONS.find(p => p.id === aiProvider)?.label ?? aiProvider;

  if (papers.length === 0) {
    return (
      <div className="content-view">
        <div className="view-hero">
          <h2 className="view-title">AI Research Assistant</h2>
          <p className="view-subtitle">Import papers first to use the AI assistant</p>
        </div>
        <div className="view-empty-state">
          <IconSparkle size={40} className="view-empty-icon" />
          <p>No papers in your library yet.</p>
        </div>
      </div>
    );
  }

  return (
    <div className="content-view ai-view">
      <div className="view-hero">
        <h2 className="view-title">AI Research Assistant</h2>
        <p className="view-subtitle">
          Ask questions with <strong>{providerLabel}</strong> using a paper as context
        </p>
      </div>

      <div className="ai-layout">
        {/* ── Left: paper picker ──────────────────────────────── */}
        <div className="ai-paper-picker">
          <div className="ai-picker-header">
            <span>Context Paper</span>
          </div>
          <div className="ai-picker-search-wrap">
            <input
              type="text"
              className="ai-picker-search"
              value={aiPaperSearchQuery}
              onChange={e => setAiPaperSearchQuery(e.target.value)}
              placeholder="Filter papers…"
              aria-label="Filter papers"
            />
          </div>
          <div className="ai-paper-list">
            {aiContextPapers.map(paper => (
              <button
                key={paper.id}
                className={`ai-paper-item ${aiSelectedPaperId === paper.id ? "active" : ""}`}
                onClick={() => setAiSelectedPaperId(paper.id)}
                aria-pressed={aiSelectedPaperId === paper.id}
              >
                <span className="ai-paper-title">{paper.title}</span>
                <span className="ai-paper-meta">{formatPaperSubtitle(paper)}</span>
              </button>
            ))}
            {aiContextPapers.length === 0 && (
              <p className="ai-picker-empty">No papers match your filter.</p>
            )}
          </div>
        </div>

        {/* ── Right: chat area ────────────────────────────────── */}
        <div className="ai-chat-area">
          {/* Selected paper context chip */}
          {aiSelectedPaper ? (
            <div className="ai-context-chip">
              <IconSparkle size={13} className="ai-context-chip-icon" />
              <div className="ai-context-chip-text">
                <span className="ai-context-chip-label">Context</span>
                <span className="ai-context-chip-title">{aiSelectedPaper.title}</span>
              </div>
            </div>
          ) : (
            <div className="ai-context-chip ai-context-chip--empty">
              <IconSparkle size={13} className="ai-context-chip-icon" />
              <span>Select a paper from the list to set context</span>
            </div>
          )}

          {/* Quick question chips */}
          <div className="quick-questions">
            {QUICK_QUESTIONS.map(([q, label]) => (
              <button
                key={label}
                className="quick-btn"
                onClick={() => setAiQuestion(q)}
                title={q}
              >
                {label}
              </button>
            ))}
          </div>

          {/* Question textarea */}
          <textarea
            className="ai-input"
            value={aiQuestion}
            onChange={e => setAiQuestion(e.target.value)}
            placeholder="Ask anything about the selected paper… (⌘↵ to send)"
            rows={3}
            onKeyDown={e => { if (e.key === "Enter" && (e.metaKey || e.ctrlKey)) void onRunAI(); }}
            aria-label="Question"
          />

          {/* Controls row */}
          <div className="ai-controls">
            <button className="btn-ai-settings" onClick={onOpenAISettings}>
              <IconSettings size={13} />
              <span>{providerLabel} · {aiModel}</span>
            </button>
            <button
              className="btn-primary"
              onClick={() => void onRunAI()}
              disabled={busy || !aiQuestion.trim() || !aiSelectedPaper}
            >
              {busy ? <Spinner size="small" /> : "Ask AI"}
            </button>
          </div>

          {/* Answer */}
          {aiAnswer && (
            <div className="ai-answer">
              <div className="ai-answer-header">
                <span className="ai-answer-label">Answer</span>
                <span className="model-badge">{aiAnswer.usedModel}</span>
              </div>
              <div className="markdown-preview">
                <ReactMarkdown remarkPlugins={[remarkGfm]}>{aiAnswer.answer}</ReactMarkdown>
              </div>
            </div>
          )}

          {/* History */}
          {aiHistory.length > 1 && (
            <div className="ai-history">
              <p className="ai-history-label">Previous answers</p>
              {aiHistory.slice(1).map((item, i) => (
                <div key={i} className="ai-history-item">
                  <p>{item.answer.slice(0, 180)}…</p>
                </div>
              ))}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
