import {
  useMemo,
  useRef,
} from "react";

import {
  FaPlus,
  FaStickyNote,
} from "react-icons/fa";

import {
  motion,
} from "framer-motion";

import {
  useNavigate,
} from "react-router-dom";

import { useNotes } from "../hooks/useNotes";

import "../styles/stickyNote.css";

export default function StickyNoteCard() {
  const navigate = useNavigate();

  const {
    notes,
    loading,
  } = useNotes();

  const lastTapRef = useRef(0);

  const tapTimeoutRef = useRef(null);

  const activeNotes = useMemo(() => {
    return notes.filter(
      (note) => !note.archived
    );
  }, [notes]);

  const totalNotes =
    activeNotes.length;

  const latestNote = useMemo(() => {
    if (
      activeNotes.length === 0
    ) {
      return null;
    }

    return [...activeNotes].sort(
      (a, b) =>
        new Date(
          b.updatedAt ||
            b.createdAt ||
            0
        ) -
        new Date(
          a.updatedAt ||
            a.createdAt ||
            0
        )
    )[0];
  }, [activeNotes]);


  const latestPreview = latestNote
    ? (
        latestNote.content ||
        latestNote.title ||
        "Untitled note"
      )
        .replace(/\s+/g, " ")
        .trim()
    : "No notes yet";

  const shortenedPreview =
    latestPreview.length > 38
      ? `${latestPreview.substring(
          0,
          38
        )}...`
      : latestPreview;


  const openNotes = () => {
    navigate("/notes");
  };

  const handleTouchEnd = (event) => {

    if (
      event.target.closest(
        ".sticky-add"
      )
    ) {
      return;
    }

    const now = Date.now();

    const timeSinceLastTap =
      now - lastTapRef.current;

    if (
      timeSinceLastTap > 0 &&
      timeSinceLastTap < 350
    ) {
      // DOUBLE TAP

      clearTimeout(
        tapTimeoutRef.current
      );

      lastTapRef.current = 0;

      openNotes();

      return;
    }


    lastTapRef.current = now;

    clearTimeout(
      tapTimeoutRef.current
    );


    tapTimeoutRef.current =
      setTimeout(() => {
        lastTapRef.current = 0;
      }, 350);
  };


  const handleDoubleClick = (
    event
  ) => {
    if (
      event.target.closest(
        ".sticky-add"
      )
    ) {
      return;
    }

    openNotes();
  };


  const createNote = (event) => {
    event.stopPropagation();

    navigate(
      "/notes?new=true"
    );
  };


  const formatUpdatedTime = () => {
    if (!latestNote) {
      return "";
    }

    const date = new Date(
      latestNote.updatedAt ||
        latestNote.createdAt
    );

    if (
      Number.isNaN(
        date.getTime()
      )
    ) {
      return "";
    }

    const now = new Date();

    const difference =
      now.getTime() -
      date.getTime();

    const minutes =
      Math.floor(
        difference /
          (1000 * 60)
      );

    if (minutes < 1) {
      return "Just now";
    }

    if (minutes < 60) {
      return `${minutes} min ago`;
    }

    const hours =
      Math.floor(
        minutes / 60
      );

    if (hours < 24) {
      return `${hours} ${
        hours === 1
          ? "hour"
          : "hours"
      } ago`;
    }

    const days =
      Math.floor(
        hours / 24
      );

    if (days < 7) {
      return `${days} ${
        days === 1
          ? "day"
          : "days"
      } ago`;
    }

    return date.toLocaleDateString(
      undefined,
      {
        day: "numeric",
        month: "short",
      }
    );
  };

  return (
    <div className="sticky-wrapper">

      <div className="sticky-hanger">

        <div
          className="
            sticky-string
            left-string
          "
        />

        <div className="sticky-pin">
          <span />
        </div>

        <div
          className="
            sticky-string
            right-string
          "
        />

      </div>


      <motion.div
        className="sticky-card"

        onDoubleClick={
          handleDoubleClick
        }

        onTouchEnd={
          handleTouchEnd
        }

        style={{
          touchAction: "manipulation",
        }}

        initial={{
          rotate: -1,
        }}

        animate={{
          rotate: [
            -1,
            1.4,
            -1.2,
            0.8,
            -0.5,
            0,
          ],
        }}

        transition={{
          duration: 5,
          repeat: Infinity,
          repeatType: "loop",
          ease: "easeInOut",
        }}

        whileTap={{
          scale: 0.98,
        }}

        whileHover={{
          y: -2,
        }}
      >


        <motion.button
          className="sticky-add"

          onClick={
            createNote
          }

          whileHover={{
            scale: 1.1,
            rotate: 5,
          }}

          whileTap={{
            scale: 0.9,
          }}

          aria-label="Create new note"
        >
          <FaPlus />
        </motion.button>


        <div className="sticky-icon">
          <FaStickyNote />
        </div>


        <h3>
          Sticky Notes
        </h3>


        <div className="sticky-count">

          {loading ? (
            <span className="sticky-loading">
              Loading...
            </span>
          ) : (
            <>
              {totalNotes}{" "}
              {totalNotes === 1
                ? "Note"
                : "Notes"}
            </>
          )}

        </div>


        <div className="sticky-preview">

          {latestNote ? (
            <>
              <strong>
                Latest
              </strong>

              <span>
                {shortenedPreview}
              </span>

              <small>
                {formatUpdatedTime()}
              </small>
            </>
          ) : (
            <span>
              Start writing your
              first note...
            </span>
          )}

        </div>


        <div className="sticky-hint">
          Double-tap to open
        </div>

      </motion.div>
    </div>
  );
}