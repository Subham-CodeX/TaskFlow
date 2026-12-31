import {
  motion,
} from "framer-motion";

export default function DeleteMessageDialog({
  count,

  canDeleteForEveryone,

  onDelete,

  onClose,

  busy = false,

  error = "",
}) {
  return (
    <motion.div
      className="message-delete-overlay"

      initial={{ opacity: 0 }}

      animate={{ opacity: 1 }}

      exit={{ opacity: 0 }}

      onClick={() => {
        if (!busy) onClose?.();
      }}
    >
      <motion.div
        className="message-delete-dialog"

        role="dialog"

        aria-modal="true"

        aria-labelledby="message-delete-title"

        initial={{
          opacity: 0,
          scale: 0.94,
          y: 12,
        }}

        animate={{
          opacity: 1,
          scale: 1,
          y: 0,
        }}

        exit={{
          opacity: 0,
          scale: 0.94,
        }}

        transition={{
          duration: 0.18,
        }}

        onClick={(event) =>
          event.stopPropagation()
        }
      >
        <h3 id="message-delete-title">
          Delete {count === 1
            ? "message"
            : `${count} messages`}?
        </h3>

        <p>
          Choose how you want to delete
          the selected messages.
        </p>

        {!canDeleteForEveryone && (
          <div className="message-delete-hint">
            You can only delete your own
            messages for both participants.
          </div>
        )}

        {error && (
          <div
            className="message-delete-error"
            role="alert"
          >
            {error}
          </div>
        )}

        <div className="message-delete-actions">
          <button
            type="button"

            disabled={busy}

            onClick={() =>
              onDelete?.("me")
            }
          >
            {busy
              ? "Deleting..."
              : "Delete for me"}
          </button>

          {canDeleteForEveryone && (
            <button
              type="button"

              disabled={busy}

              onClick={() =>
                onDelete?.("everyone")
              }
            >
              Delete for both
            </button>
          )}

          <button
            type="button"

            className="message-delete-cancel"

            disabled={busy}

            onClick={onClose}
          >
            Cancel
          </button>
        </div>
      </motion.div>
    </motion.div>
  );
}
