import { type ReactNode, useEffect, useId, useLayoutEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { IconX } from "./icons";

/* ── Spinner ─────────────────────────────────────────────────────── */

export function Spinner({ size = 16 }: { size?: number }) {
  return <span className="spinner" style={{ width: size, height: size }} aria-label="Loading" />;
}

/* ── Progress ring (reading progress on cards) ───────────────────── */

export function ProgressRing({ value, size = 18 }: { value: number; size?: number }) {
  const clamped = Math.max(0, Math.min(100, value));
  const r = (size - 3) / 2;
  const c = 2 * Math.PI * r;
  return (
    <svg width={size} height={size} className="progress-ring" aria-label={`${Math.round(clamped)}% read`}>
      <circle cx={size / 2} cy={size / 2} r={r} className="progress-ring-track" />
      {clamped > 0 && (
        <circle
          cx={size / 2}
          cy={size / 2}
          r={r}
          className="progress-ring-fill"
          strokeDasharray={c}
          strokeDashoffset={c * (1 - clamped / 100)}
          transform={`rotate(-90 ${size / 2} ${size / 2})`}
        />
      )}
    </svg>
  );
}

/* ── Modal ───────────────────────────────────────────────────────── */

type ModalProps = {
  isOpen: boolean;
  onClose: () => void;
  title: string;
  description?: string;
  size?: "sm" | "md" | "lg";
  children: ReactNode;
  footer?: ReactNode;
};

export function Modal({ isOpen, onClose, title, description, size = "md", children, footer }: ModalProps) {
  const titleId = useId();
  const onCloseRef = useRef(onClose);
  onCloseRef.current = onClose;

  useEffect(() => {
    if (!isOpen) return;
    const handleKey = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        event.stopPropagation();
        onCloseRef.current();
      }
    };
    document.addEventListener("keydown", handleKey);
    return () => document.removeEventListener("keydown", handleKey);
  }, [isOpen]);

  if (!isOpen) return null;

  return (
    <div className="modal-overlay" onMouseDown={onClose}>
      <div
        className={`modal modal-${size}`}
        role="dialog"
        aria-modal="true"
        aria-labelledby={titleId}
        onMouseDown={(event) => event.stopPropagation()}
      >
        <header className="modal-header">
          <div>
            <h2 id={titleId}>{title}</h2>
            {description && <p className="modal-description">{description}</p>}
          </div>
          <button className="icon-btn" onClick={onClose} aria-label="Close">
            <IconX />
          </button>
        </header>
        <div className="modal-body">{children}</div>
        {footer && <footer className="modal-footer">{footer}</footer>}
      </div>
    </div>
  );
}

/* ── Dropdown menu ───────────────────────────────────────────────── */

export type MenuItem =
  | { kind?: "item"; label: string; icon?: ReactNode; onSelect: () => void; danger?: boolean; disabled?: boolean; hint?: string }
  | { kind: "separator" }
  | { kind: "label"; label: string };

type MenuProps = {
  trigger: (props: { open: boolean; toggle: () => void }) => ReactNode;
  items: MenuItem[];
  align?: "start" | "end";
};

/**
 * Rendered in a portal with fixed positioning so it is never clipped by scroll containers
 * or covered by neighbouring cards; flips above the trigger when there is no room below.
 */
export function Menu({ trigger, items, align = "end" }: MenuProps) {
  const [open, setOpen] = useState(false);
  const [position, setPosition] = useState<{ top: number; left?: number; right?: number } | null>(null);
  const rootRef = useRef<HTMLDivElement | null>(null);
  const menuRef = useRef<HTMLDivElement | null>(null);

  useLayoutEffect(() => {
    if (!open) {
      setPosition(null);
      return;
    }
    const anchor = rootRef.current?.getBoundingClientRect();
    const menu = menuRef.current;
    if (!anchor || !menu) return;
    const height = menu.offsetHeight;
    const width = menu.offsetWidth;
    const below = anchor.bottom + 6;
    const top = below + height > window.innerHeight - 8 && anchor.top - 6 - height > 8 ? anchor.top - 6 - height : Math.min(below, window.innerHeight - height - 8);
    if (align === "end") {
      setPosition({ top, right: Math.max(8, window.innerWidth - anchor.right) });
    } else {
      setPosition({ top, left: Math.min(anchor.left, window.innerWidth - width - 8) });
    }
  }, [open, align]);

  useEffect(() => {
    if (!open) return;
    const close = () => setOpen(false);
    const handlePointer = (event: MouseEvent) => {
      const target = event.target as Node;
      if (!rootRef.current?.contains(target) && !menuRef.current?.contains(target)) close();
    };
    const handleKey = (event: KeyboardEvent) => {
      if (event.key === "Escape") close();
    };
    const handleScroll = (event: Event) => {
      if (!menuRef.current?.contains(event.target as Node)) close();
    };
    document.addEventListener("mousedown", handlePointer);
    document.addEventListener("keydown", handleKey);
    window.addEventListener("scroll", handleScroll, true);
    window.addEventListener("resize", close);
    return () => {
      document.removeEventListener("mousedown", handlePointer);
      document.removeEventListener("keydown", handleKey);
      window.removeEventListener("scroll", handleScroll, true);
      window.removeEventListener("resize", close);
    };
  }, [open]);

  return (
    <div className={`menu-root ${open ? "open" : ""}`} ref={rootRef}>
      {trigger({ open, toggle: () => setOpen((value) => !value) })}
      {open &&
        createPortal(
          <div
            ref={menuRef}
            className="menu"
            role="menu"
            style={{ top: position?.top ?? -9999, left: position?.left, right: position?.right, visibility: position ? "visible" : "hidden" }}
            onMouseDown={(event) => event.stopPropagation()}
            onClick={(event) => event.stopPropagation()}
          >
            {items.map((item, index) => {
              if (item.kind === "separator") return <div key={index} className="menu-separator" />;
              if (item.kind === "label") return <div key={index} className="menu-label">{item.label}</div>;
              return (
                <button
                  key={index}
                  role="menuitem"
                  className={`menu-item ${item.danger ? "danger" : ""}`}
                  disabled={item.disabled}
                  onClick={() => {
                    setOpen(false);
                    item.onSelect();
                  }}
                >
                  {item.icon && <span className="menu-item-icon">{item.icon}</span>}
                  <span className="menu-item-label">{item.label}</span>
                  {item.hint && <span className="menu-item-hint">{item.hint}</span>}
                </button>
              );
            })}
          </div>,
          document.body
        )}
    </div>
  );
}

/* ── Segmented control ───────────────────────────────────────────── */

export function Segmented<T extends string>({
  value,
  options,
  onChange,
  size = "md"
}: {
  value: T;
  options: Array<{ value: T; label: ReactNode; title?: string }>;
  onChange: (value: T) => void;
  size?: "sm" | "md";
}) {
  return (
    <div className={`segmented segmented-${size}`} role="tablist">
      {options.map((option) => (
        <button
          key={option.value}
          role="tab"
          aria-selected={option.value === value}
          title={option.title}
          className={option.value === value ? "active" : ""}
          onClick={() => onChange(option.value)}
        >
          {option.label}
        </button>
      ))}
    </div>
  );
}

/* ── Empty state ─────────────────────────────────────────────────── */

export function EmptyState({
  icon,
  title,
  children,
  action
}: {
  icon?: ReactNode;
  title: string;
  children?: ReactNode;
  action?: ReactNode;
}) {
  return (
    <div className="empty-state">
      {icon && <div className="empty-state-icon">{icon}</div>}
      <h3>{title}</h3>
      {children && <p>{children}</p>}
      {action && <div className="empty-state-action">{action}</div>}
    </div>
  );
}

/* ── Toasts ──────────────────────────────────────────────────────── */

export type ToastTone = "info" | "success" | "error" | "progress";
export type ToastState = { id: number; message: string; tone: ToastTone } | null;

export function Toast({ toast, onDismiss }: { toast: ToastState; onDismiss: () => void }) {
  if (!toast) return null;
  return (
    <div className={`toast toast-${toast.tone}`} role={toast.tone === "error" ? "alert" : "status"}>
      {toast.tone === "progress" && <Spinner size={14} />}
      <span className="toast-message">{toast.message}</span>
      {toast.tone !== "progress" && (
        <button className="toast-close" onClick={onDismiss} aria-label="Dismiss">
          <IconX size={12} />
        </button>
      )}
    </div>
  );
}
