import {
  useEffect,
  useMemo,
  useState,
} from "react";

import {
  FaArrowLeft,
  FaPlus,
} from "react-icons/fa";

import {
  useNavigate,
  useSearchParams,
} from "react-router-dom";

import {
  AnimatePresence,
  motion,
} from "framer-motion";

import { useNotes } from "../hooks/useNotes";

import NoteCard from "../components/NoteCard";
import NoteModal from "../components/NoteModal";
import SearchBar from "../components/SearchBar";
import EmptyState from "../components/EmptyState";

import "../styles/notes.css";


export default function Notes() {

  const navigate = useNavigate();

  const [
    searchParams,
    setSearchParams,
  ] = useSearchParams();

  const {
    notes,
    loading,
    error,

    syncing,
    syncError,
    pendingCount,
    isOffline,
  } = useNotes();

  const [
    search,
    setSearch,
  ] = useState("");

  const [activeFilter, setActiveFilter] =
    useState("all");

  const [
    noteModalOpen,
    setNoteModalOpen,
  ] = useState(false);

  const [
    selectedNote,
    setSelectedNote,
  ] = useState(null);

  const openCreateNote = () => {

    setSelectedNote(null);

    setNoteModalOpen(true);

  };

  const openEditNote = (note) => {

    setSelectedNote(note);

    setNoteModalOpen(true);

  };

  const closeNoteModal = () => {

    setSelectedNote(null);

    setNoteModalOpen(false);

  };


  useEffect(() => {

    if (searchParams.get("new") !== "true") {
      return;
    }

    const timer = setTimeout(() => {

      setSelectedNote(null);

      setNoteModalOpen(true);

      const nextParams = new URLSearchParams(
        searchParams
      );

      nextParams.delete("new");

      setSearchParams(nextParams, {
        replace: true,
      });

    }, 0);

    return () => {
      clearTimeout(timer);
    };

  }, [
    searchParams,
    setSearchParams,
  ]);


  const filteredNotes = useMemo(() => {

    const keyword = search
      .toLowerCase()
      .trim();

    return notes.filter((note) => {

      let matchesFilter = false;

      switch (activeFilter) {

        case "favorites":

          matchesFilter =
            note.favorite &&
            !note.archived;

          break;

        case "pinned":

          matchesFilter =
            note.isPinned &&
            !note.archived;

          break;

        case "archived":

          matchesFilter =
            Boolean(note.archived);

          break;

        default:

          matchesFilter =
            !note.archived;
      }

      if (!matchesFilter) {
        return false;
      }

      if (!keyword) {
        return true;
      }

      return (

        (note.title || "")
          .toLowerCase()
          .includes(keyword) ||

        (note.content || "")
          .toLowerCase()
          .includes(keyword)

      );

    });

  }, [
    notes,
    search,
    activeFilter,
  ]);


  return (

    <div className="notes-page">

      <header className="notes-header">

        <button
          onClick={() =>
            navigate(-1)
          }
          className="back-btn"
          aria-label="Go back"
        >

          <FaArrowLeft />

        </button>


        <div>

          <h1>
            Sticky Notes
          </h1>

          <p>

            {notes.length}{" "}

            {notes.length === 1
              ? "Note"
              : "Notes"}

          </p>


          <div
            className="notes-sync-status"
            role="status"
          >

            {isOffline ? (

              <span className="notes-offline">
                Offline mode
              </span>

            ) : syncing ? (

              <span>
                Synchronizing...
              </span>

            ) : syncError ? (

              <span className="notes-offline">
                Sync postponed
              </span>

            ) : null}


            {pendingCount > 0 && (

              <span>
                {pendingCount} pending
              </span>

            )}

          </div>


          {error && (

            <p role="alert">
              {error}
            </p>

          )}

        </div>

      </header>


      <SearchBar
        value={search}
        onChange={setSearch}
      />


      <div className="notes-filter-bar">

        {[
          {
            id: "all",
            label: "All Notes",
          },
          {
            id: "pinned",
            label: "Pinned",
          },
          {
            id: "favorites",
            label: "Favorites",
          },
          {
            id: "archived",
            label: "Archived",
          },
        ].map((filter) => (

          <button
            key={filter.id}
            type="button"

            className={`notes-filter-btn ${
              activeFilter === filter.id
                ? "active"
                : ""
            }`}

            aria-pressed={
              activeFilter === filter.id
            }

            onClick={() =>
              setActiveFilter(filter.id)
            }
          >

            {filter.label}

          </button>

        ))}

      </div>


      {loading ? (

        <div className="notes-loading">

          Loading notes...

        </div>

      ) : filteredNotes.length > 0 ? (

        <motion.div
          className="notes-grid"
          layout
        >

          <AnimatePresence>

            {filteredNotes.map(
              (note) => (

                <NoteCard
                  key={note._id}
                  note={note}
                  onEdit={
                    openEditNote
                  }
                />

              )
            )}

          </AnimatePresence>

        </motion.div>

      ) : (

        <EmptyState />

      )}


      <motion.button
        className="notes-fab"

        onClick={
          openCreateNote
        }

        whileHover={{
          scale: 1.08,
        }}

        whileTap={{
          scale: 0.9,
        }}

        aria-label="Create new note"
      >

        <FaPlus />

      </motion.button>


      {noteModalOpen && (

        <NoteModal
          key={
            selectedNote?._id || "new-note"
          }

          isOpen={noteModalOpen}

          onClose={closeNoteModal}

          note={selectedNote}
        />

      )}

    </div>

  );

}
