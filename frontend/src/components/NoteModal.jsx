import {
  useEffect,
  useRef,
  useState,
} from "react";

import {
  FaTimes,
  FaThumbtack,
  FaTrash,
  FaCheck,
} from "react-icons/fa";

import {
  motion,
  AnimatePresence,
} from "framer-motion";

import { useNotes } from "../hooks/useNotes";

import "../styles/noteModal.css";

const NOTE_COLORS = [
  "#FFF9C4",
  "#FFE0B2",
  "#FFCDD2",
  "#E1BEE7",
  "#D1C4E9",
  "#BBDEFB",
  "#C8E6C9",
  "#B2EBF2",
];

const getDraft = (
  title,
  content,
  color,
  isPinned
) => ({
  title: title.trim(),
  content: content.trim(),
  color,
  isPinned,
});

export default function NoteModal({
  isOpen,
  onClose,
  note = null,
}) {
  const {
    addNote,
    editNote,
    removeNote,
  } = useNotes();

  const isEditing = Boolean(note);

  const [title, setTitle] = useState(
    note?.title || ""
  );

  const [content, setContent] = useState(
    note?.content || ""
  );

  const [color, setColor] = useState(
    note?.color || NOTE_COLORS[0]
  );

  const [isPinned, setIsPinned] = useState(
    Boolean(note?.isPinned)
  );

  const [saving, setSaving] =
    useState(false);

  const [saveStatus, setSaveStatus] =
    useState("");

  const [deleteLoading, setDeleteLoading] =
    useState(false);

  const autoSaveTimer = useRef(null);

  const mounted = useRef(false);

  const actionRunning = useRef(false);

  const saveQueue = useRef(
    Promise.resolve()
  );

  const lastSavedDraft = useRef(
    JSON.stringify(
      getDraft(
        note?.title || "",
        note?.content || "",
        note?.color || NOTE_COLORS[0],
        Boolean(note?.isPinned)
      )
    )
  );


  useEffect(() => {
    mounted.current = true;

    return () => {
      mounted.current = false;

      clearTimeout(
        autoSaveTimer.current
      );
    };
  }, []);


  const persistExisting = (draft) => {
    const serialized =
      JSON.stringify(draft);

    const operation = saveQueue.current
      .then(async () => {
        if (
          serialized ===
          lastSavedDraft.current
        ) {
          return;
        }

        if (!draft.content) {
          throw new Error(
            "Note content is required"
          );
        }

        await editNote(
          note._id,
          draft
        );

        lastSavedDraft.current =
          serialized;
      });

    saveQueue.current =
      operation.catch(() => {});

    return operation;
  };

  const scheduleAutoSave = (draft) => {
    clearTimeout(
      autoSaveTimer.current
    );

    if (
      !isEditing ||
      !draft.content ||
      actionRunning.current
    ) {
      return;
    }

    setSaveStatus("Unsaved changes");

    autoSaveTimer.current =
      setTimeout(async () => {
        if (
          !mounted.current ||
          actionRunning.current
        ) {
          return;
        }

        try {
          setSaving(true);

          await persistExisting(draft);

          if (mounted.current) {
            setSaveStatus("Saved");
          }

        } catch {
          if (mounted.current) {
            setSaveStatus("Save failed");
          }

        } finally {
          if (mounted.current) {
            setSaving(false);
          }
        }
      }, 700);
  };

  const handleTitleChange = (value) => {
    setTitle(value);

    scheduleAutoSave(
      getDraft(
        value,
        content,
        color,
        isPinned
      )
    );
  };

  const handleContentChange = (value) => {
    setContent(value);

    scheduleAutoSave(
      getDraft(
        title,
        value,
        color,
        isPinned
      )
    );
  };

  const handleColorChange = (value) => {
    setColor(value);

    scheduleAutoSave(
      getDraft(
        title,
        content,
        value,
        isPinned
      )
    );
  };

  const handlePinChange = () => {
    const nextPinned = !isPinned;

    setIsPinned(nextPinned);

    scheduleAutoSave(
      getDraft(
        title,
        content,
        color,
        nextPinned
      )
    );
  };

  const handleSave = async () => {
    if (actionRunning.current) {
      return;
    }

    const draft = getDraft(
      title,
      content,
      color,
      isPinned
    );

    if (!draft.content) {
      setSaveStatus(
        "Note content is required"
      );

      return;
    }

    actionRunning.current = true;

    clearTimeout(
      autoSaveTimer.current
    );

    try {
      setSaving(true);

      if (isEditing) {
        await persistExisting(draft);

      } else {
        await addNote({
          ...draft,

          archived: false,
          favorite: false,
        });
      }

      if (mounted.current) {
        setSaveStatus("Saved");

        onClose();
      }

    } catch {
      if (mounted.current) {
        setSaveStatus("Save failed");
      }

    } finally {
      actionRunning.current = false;

      if (mounted.current) {
        setSaving(false);
      }
    }
  };

  const handleClose = async () => {
    if (actionRunning.current) {
      return;
    }

    if (isEditing) {
      await handleSave();

      return;
    }


    if (title.trim() || content.trim()) {
      const confirmed = window.confirm(
        "Discard this unsaved note?"
      );

      if (!confirmed) {
        return;
      }
    }

    clearTimeout(
      autoSaveTimer.current
    );

    onClose();
  };

  const handleDelete = async () => {
    if (
      !note?._id ||
      actionRunning.current
    ) {
      return;
    }

    const confirmed = window.confirm(
      "Delete this note?"
    );

    if (!confirmed) return;

    actionRunning.current = true;

    clearTimeout(
      autoSaveTimer.current
    );

    try {
      setDeleteLoading(true);

      await saveQueue.current;

      await removeNote(note._id);

      if (mounted.current) {
        onClose();
      }

    } catch {
      if (mounted.current) {
        setSaveStatus("Delete failed");
      }

    } finally {
      actionRunning.current = false;

      if (mounted.current) {
        setDeleteLoading(false);
      }
    }
  };

  return (
    <AnimatePresence>
      {isOpen && (
        <>
          <motion.div
            className="note-modal-overlay"
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            onClick={handleClose}
          />

          <motion.div
            className="note-modal"
            style={{
              backgroundColor: color,
            }}
            initial={{
              y: "100%",
              opacity: 0.7,
              scale: 0.98,
            }}
            animate={{
              y: 0,
              opacity: 1,
              scale: 1,
            }}
            exit={{
              y: 0,
              opacity: 0.7,
              scale: 0.98,
            }}
            transition={{
              type: "spring",
              stiffness: 350,
              damping: 30,
              mass: 0.8,
            }}
            drag="y"
            dragConstraints={{
              top: 0,
              bottom: 0,
            }}
            dragElastic={{
              top: 0,
              bottom: 0.2,
            }}
            onClick={(event) =>
              event.stopPropagation()
            }
          >
            <div className="note-modal-handle" />

            <div className="note-modal-header">
              <button
                type="button"
                className="note-icon-btn"
                onClick={handleClose}
                disabled={deleteLoading}
                aria-label="Close note"
              >
                <FaTimes />
              </button>

              <div
                className="note-save-status"
                role="status"
              >
                {saving
                  ? "Saving..."
                  : saveStatus}
              </div>

              <button
                type="button"
                className={`note-icon-btn ${
                  isPinned
                    ? "pinned"
                    : ""
                }`}
                onClick={handlePinChange}
                disabled={deleteLoading}
                aria-label={
                  isPinned
                    ? "Unpin note"
                    : "Pin note"
                }
                aria-pressed={isPinned}
              >
                <FaThumbtack />
              </button>
            </div>

            <input
              className="note-title-input"
              placeholder="Title"
              value={title}
              disabled={deleteLoading}
              onChange={(event) =>
                handleTitleChange(
                  event.target.value
                )
              }
            />

            <textarea
              className="note-content-input"
              placeholder="Write your note..."
              value={content}
              disabled={deleteLoading}
              onChange={(event) =>
                handleContentChange(
                  event.target.value
                )
              }
              autoFocus
            />

            <div className="note-color-section">
              <span>Color</span>

              <div className="note-colors">
                {NOTE_COLORS.map(
                  (noteColor) => (
                    <button
                      type="button"
                      key={noteColor}
                      className={`note-color ${
                        color === noteColor
                          ? "selected"
                          : ""
                      }`}
                      style={{
                        backgroundColor:
                          noteColor,
                      }}
                      disabled={deleteLoading}
                      aria-label={
                        `Note color ${noteColor}`
                      }
                      aria-pressed={
                        color === noteColor
                      }
                      onClick={() =>
                        handleColorChange(
                          noteColor
                        )
                      }
                    />
                  )
                )}
              </div>
            </div>

            <div className="note-modal-actions">
              {isEditing && (
                <button
                  type="button"
                  className="note-delete-btn"
                  onClick={handleDelete}
                  disabled={deleteLoading}
                >
                  <FaTrash />

                  {deleteLoading
                    ? "Deleting..."
                    : "Delete"}
                </button>
              )}

              <button
                type="button"
                className="note-save-btn"
                onClick={handleSave}
                disabled={
                  saving ||
                  deleteLoading ||
                  !content.trim()
                }
              >
                <FaCheck />

                {saving
                  ? "Saving..."
                  : isEditing
                    ? "Save Changes"
                    : "Save Note"}
              </button>
            </div>
          </motion.div>
        </>
      )}
    </AnimatePresence>
  );
}
