import { Modal } from "../Modal";

const CATEGORY_COLOR_PALETTE = [
  "#ef4444", "#f97316", "#f59e0b", "#eab308",
  "#84cc16", "#22c55e", "#14b8a6", "#06b6d4",
  "#3b82f6", "#8b5cf6",
] as const;

type CategoryModalProps = {
  isOpen: boolean;
  isEditing: boolean;
  name: string;
  color: string;
  setName: (v: string) => void;
  setColor: (v: string) => void;
  onSave: () => void;
  onClose: () => void;
};

export function CategoryModal({
  isOpen, isEditing, name, color,
  setName, setColor, onSave, onClose,
}: CategoryModalProps) {
  return (
    <Modal
      isOpen={isOpen}
      onClose={onClose}
      title={isEditing ? "Edit Category" : "New Category"}
    >
      <div className="modal-form">
        <label className="modal-field">
          <span className="field-label">Name</span>
          <input
            type="text"
            value={name}
            onChange={e => setName(e.target.value)}
            placeholder="e.g. Machine Learning"
            autoFocus
            onKeyDown={e => e.key === "Enter" && name.trim() && void onSave()}
          />
        </label>

        <label className="modal-field">
          <span className="field-label">Color</span>
          <div className="category-color-palette" role="radiogroup" aria-label="Choose a color">
            {CATEGORY_COLOR_PALETTE.map((c, i) => (
              <button
                key={c}
                type="button"
                className={`category-color-swatch ${color === c ? "active" : ""}`}
                style={{ backgroundColor: c }}
                onClick={() => setColor(c)}
                aria-label={`Color option ${i + 1}`}
                aria-pressed={color === c}
              />
            ))}
          </div>
        </label>

        <div className="modal-actions">
          <button className="btn-secondary" onClick={onClose}>Cancel</button>
          <button
            className="btn-primary"
            onClick={() => void onSave()}
            disabled={!name.trim()}
          >
            {isEditing ? "Update" : "Create"}
          </button>
        </div>
      </div>
    </Modal>
  );
}
