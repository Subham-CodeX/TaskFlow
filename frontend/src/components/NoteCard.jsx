import {
  useRef,
  useEffect,
} from "react";

import {
  FaThumbtack,
  FaTrash,
  FaEdit,
  FaStar,
  FaRegStar,
  FaArchive,
  FaUndo,
} from "react-icons/fa";

import { motion } from "framer-motion";
import { useNotes } from "../hooks/useNotes";
import "../styles/noteCard.css";


export default function NoteCard({
  note,
  onEdit,
}) {

  const {
    togglePin,
    removeNote,
    toggleFavorite,
    toggleArchive,
  } = useNotes();

  const lastTapRef =
    useRef(0);

  const tapTimerRef =
    useRef(null);


  useEffect(() => {

    return () => {

      clearTimeout(
        tapTimerRef.current
      );

    };

  }, []);

  const handleOpenNote = () => {

    onEdit(note);

  };

  const handlePointerUp = (
    event
  ) => {

    if (
      event.pointerType === "mouse"
    ) {
      return;
    }


    if (
      event.target.closest(
        ".note-pin-btn"
      ) ||
      event.target.closest(
        ".note-card-actions"
      )
    ) {
      return;
    }


    const now =
      Date.now();


    const timeSinceLastTap =
      now -
      lastTapRef.current;


    if (
      lastTapRef.current !== 0 &&
      timeSinceLastTap < 450
    ) {

      clearTimeout(
        tapTimerRef.current
      );

      lastTapRef.current = 0;


      handleOpenNote();

      return;
    }

    lastTapRef.current =
      now;

    clearTimeout(
      tapTimerRef.current
    );

    tapTimerRef.current =
      setTimeout(() => {

        lastTapRef.current = 0;

      }, 450);

  };

  const handleDoubleClick = (
    event
  ) => {

    if (
      event.target.closest(
        ".note-pin-btn"
      ) ||
      event.target.closest(
        ".note-card-actions"
      )
    ) {
      return;
    }

    handleOpenNote();

  };

  const handleDelete = async (
    event
  ) => {

    event.stopPropagation();

    const confirmed =
      window.confirm(
        "Delete this note?"
      );

    if (!confirmed) {
      return;
    }

    try {

      await removeNote(
        note._id
      );

    } catch (error) {

      console.error(
        "Delete error:",
        error
      );

    }

  };

  const handlePin = async (
    event
  ) => {

    event.stopPropagation();

    try {

      await togglePin(
        note
      );

    } catch (error) {

      console.error(
        "Pin error:",
        error
      );

    }

  };

  const handleFavorite = async (
    event
  ) => {

    event.stopPropagation();


    try {

      await toggleFavorite(
        note
      );

    } catch {

      window.alert(
        "Unable to update favorite status."
      );

    }

  };

  const handleArchive = async (
    event
  ) => {

    event.stopPropagation();


    try {

      await toggleArchive(
        note
      );

    } catch {

      window.alert(
        "Unable to update archive status."
      );

    }

  };

  const handleEditButton = (
    event
  ) => {

    event.stopPropagation();

    handleOpenNote();

  };


  return (

    <motion.div

      className="note-card"


      style={{
        backgroundColor:
          note.color,

        touchAction:
          "manipulation",

        WebkitTapHighlightColor:
          "transparent",

        WebkitUserSelect:
          "none",

        userSelect:
          "none",
      }}

      layout

      initial={{
        opacity: 0,
        y: 20,
        scale: 0.94,
      }}

      animate={{
        opacity: 1,
        y: 0,
        scale: 1,
      }}

      exit={{
        opacity: 0,
        y: -15,
        scale: 0.92,
      }}

      whileHover={{
        y: -6,
        scale: 1.015,
      }}

      whileTap={{
        scale: 0.96,
        y: -2,
      }}

      transition={{

        layout: {
          duration: 0.35,
          ease:
            "easeInOut",
        },

        opacity: {
          duration: 0.25,
        },

        y: {
          type: "spring",
          stiffness: 350,
          damping: 24,
        },

        scale: {
          type: "spring",
          stiffness: 400,
          damping: 25,
        },

      }}

      onDoubleClick={
        handleDoubleClick
      }

      onPointerUp={
        handlePointerUp
      }

    >


      <button

        type="button"

        className={`note-pin-btn ${
          note.isPinned
            ? "active"
            : ""
        }`}

        onClick={
          handlePin
        }

        aria-label={
          note.isPinned
            ? "Unpin note"
            : "Pin note"
        }

        aria-pressed={
          Boolean(note.isPinned)
        }

      >

        <FaThumbtack />

      </button>


      {note.title && (

        <h3>
          {note.title}
        </h3>

      )}


      <p>
        {note.content}
      </p>


      <div className="note-card-footer">

        <small>

          {new Date(
            note.updatedAt ||
            note.createdAt
          ).toLocaleDateString()}

        </small>


        {note.syncStatus === "pending" && (
          <small className="note-pending-label">
            Pending
          </small>
        )}


        <div className="note-card-actions">

          <button

            type="button"

            onClick={
              handleFavorite
            }

            className={
              note.favorite
                ? "note-favorite-active"
                : ""
            }

            aria-label={
              note.favorite
                ? "Remove from favorites"
                : "Add to favorites"
            }

            aria-pressed={
              Boolean(note.favorite)
            }

          >

            {note.favorite
              ? <FaStar />
              : <FaRegStar />}

          </button>


          <button

            type="button"

            onClick={
              handleArchive
            }

            aria-label={
              note.archived
                ? "Restore note"
                : "Archive note"
            }

          >

            {note.archived
              ? <FaUndo />
              : <FaArchive />}

          </button>


          {/* EDIT BUTTON */}

          <button

            type="button"

            onClick={
              handleEditButton
            }

            aria-label="Edit note"

          >

            <FaEdit />

          </button>


          <button

            type="button"

            onClick={
              handleDelete
            }

            aria-label="Delete note"

          >

            <FaTrash />

          </button>

        </div>

      </div>

    </motion.div>

  );

}
