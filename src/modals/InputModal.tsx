import { useRef } from "react";
import { Modal } from "../Modal";

type InputModalProps = {
  isOpen: boolean;
  title: string;
  value: string;
  onChange: (v: string) => void;
  onConfirm: () => void;
  onCancel: () => void;
};

export function InputModal({ isOpen, title, value, onChange, onConfirm, onCancel }: InputModalProps) {
  return (
    <Modal isOpen={isOpen} onClose={onCancel} title={title}>
      <div className="modal-form">
        <input
          type="text"
          value={value}
          onChange={e => onChange(e.target.value)}
          autoFocus
          onKeyDown={e => {
            if (e.key === "Enter" && value.trim()) onConfirm();
          }}
          aria-label={title}
        />
        <div className="modal-actions">
          <button className="btn-secondary" onClick={onCancel}>Cancel</button>
          <button
            className="btn-primary"
            onClick={onConfirm}
            disabled={!value.trim()}
          >
            OK
          </button>
        </div>
      </div>
    </Modal>
  );
}
