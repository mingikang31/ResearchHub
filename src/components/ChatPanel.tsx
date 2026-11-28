import { type ReactNode, useEffect, useRef, useState } from "react";
import type { AIAnswer } from "../types";
import { Markdown } from "./Markdown";
import { Spinner } from "./ui";
import { IconCopy, IconSend, IconSparkle } from "./icons";

export type ChatTurn = {
  id: string;
  question: string;
  paperIds: string[];
  status: "pending" | "done" | "error";
  answer?: AIAnswer;
  error?: string;
};

type ChatPanelProps = {
  turns: ChatTurn[];
  onSend: (question: string) => void;
  onCopy: (text: string) => void;
  modelLabel: string;
  onOpenSettings: () => void;
  quickPrompts: Array<{ label: string; prompt: string }>;
  emptyTitle: string;
  emptyText: string;
  disabled?: boolean;
  disabledHint?: string;
  placeholder?: string;
  contextSlot?: ReactNode;
  onOpenPaper?: (paperId: string) => void;
  onOpenExternal?: (url: string) => void;
};

export function ChatPanel({
  turns,
  onSend,
  onCopy,
  modelLabel,
  onOpenSettings,
  quickPrompts,
  emptyTitle,
  emptyText,
  disabled,
  disabledHint,
  placeholder = "Ask a question…",
  contextSlot,
  onOpenPaper,
  onOpenExternal
}: ChatPanelProps) {
  const [draft, setDraft] = useState("");
  const threadRef = useRef<HTMLDivElement | null>(null);
  const inputRef = useRef<HTMLTextAreaElement | null>(null);
  const pending = turns.some((turn) => turn.status === "pending");

  useEffect(() => {
    const element = threadRef.current;
    if (element) element.scrollTo({ top: element.scrollHeight, behavior: "smooth" });
  }, [turns]);

  useEffect(() => {
    const element = inputRef.current;
    if (!element) return;
    element.style.height = "auto";
    element.style.height = `${Math.min(element.scrollHeight, 180)}px`;
  }, [draft]);

  const send = (text = draft) => {
    const question = text.trim();
    if (!question || disabled || pending) return;
    onSend(question);
    setDraft("");
  };

  return (
    <div className="chat">
      <div className="chat-thread" ref={threadRef}>
        {turns.length === 0 ? (
          <div className="chat-empty">
            <h3>{emptyTitle}</h3>
            <p>{disabled && disabledHint ? disabledHint : emptyText}</p>
            {!disabled && (
              <div className="suggestion-grid">
                {quickPrompts.slice(0, 4).map((prompt) => (
                  <button key={prompt.label} className="suggestion" onClick={() => send(prompt.prompt)}>
                    <strong>{prompt.label}</strong>
                    <span>{prompt.prompt}</span>
                  </button>
                ))}
              </div>
            )}
          </div>
        ) : (
          turns.map((turn) => (
            <div key={turn.id} className="chat-turn">
              <div className="chat-question">{turn.question}</div>
              {turn.status === "pending" && (
                <div className="chat-pending">
                  <Spinner size={14} /> Reading and thinking…
                </div>
              )}
              {turn.status === "error" && <div className="chat-error">{turn.error}</div>}
              {turn.status === "done" && turn.answer && (
                <div className="chat-answer">
                  <Markdown onOpenPaper={onOpenPaper} onOpenExternal={onOpenExternal}>
                    {turn.answer.answer}
                  </Markdown>
                  <div className="chat-meta">
                    <IconSparkle size={12} /> {turn.answer.usedModel}
                    <button className="icon-btn sm" title="Copy answer" onClick={() => onCopy(turn.answer!.answer)}>
                      <IconCopy size={12} />
                    </button>
                  </div>
                </div>
              )}
            </div>
          ))
        )}
      </div>

      <div className="composer">
        {contextSlot}
        {turns.length > 0 && !disabled && (
          <div className="quick-row">
            {quickPrompts.map((prompt) => (
              <button key={prompt.label} className="chip chip-sm outline" onClick={() => send(prompt.prompt)} disabled={pending}>
                {prompt.label}
              </button>
            ))}
          </div>
        )}
        <div className="composer-box">
          <textarea
            ref={inputRef}
            rows={1}
            value={draft}
            disabled={disabled}
            placeholder={disabled && disabledHint ? disabledHint : placeholder}
            onChange={(event) => setDraft(event.target.value)}
            onKeyDown={(event) => {
              if (event.key === "Enter" && !event.shiftKey && !event.nativeEvent.isComposing) {
                event.preventDefault();
                send();
              }
            }}
          />
          <div className="composer-row">
            <button className="model-pill" onClick={onOpenSettings} title="Change model or API keys">
              <IconSparkle size={11} /> {modelLabel}
            </button>
            <span className="spacer" />
            <span className="subtle composer-hint">↵ to send · ⇧↵ new line</span>
            <button className="send-btn" onClick={() => send()} disabled={disabled || pending || !draft.trim()} aria-label="Send">
              {pending ? <Spinner size={14} /> : <IconSend size={15} />}
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
