import {
  FaArrowLeft,
  FaTrashAlt,
} from "react-icons/fa";

export default function MessageSelectionHeader({
  count,
  onCancel,
  onDelete,
  busy = false,
}) {
  return (
    <header className="chat-selection-header">
      <button
        type="button"

        className="chat-selection-action"

        onClick={onCancel}

        disabled={busy}

        aria-label="Exit message selection"
      >
        <FaArrowLeft />
      </button>

      <div className="chat-selection-count">
        <strong>{count}</strong>

        <span> selected</span>
      </div>

      <button
        type="button"

        className="chat-selection-action delete-action"

        onClick={onDelete}

        disabled={busy || count === 0}

        aria-label="Delete selected messages"
      >
        <FaTrashAlt />
      </button>
    </header>
  );
}
