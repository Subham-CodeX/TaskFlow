import {
  useEffect,
  useState,
  useCallback,
  useRef,
} from "react";

import { Capacitor } from "@capacitor/core";

import NotesContext from "./notesContextBase";

import { useAuth } from "./AuthContext";

import useAppLifecycle
  from "../hooks/useAppLifecycle";

import {
  getAuthToken,
} from "../services/sessionStorage";

import {
  getLocalNotes,
  createLocalNote,
  updateLocalNote,
  deleteLocalNote,
  getPendingNotes,
} from "../services/noteStorage/androidNoteStorage";

import {
  synchronizeNotes,
  noteRequest,
  assertNoteSession,
} from "../services/noteSync";

import {
  PRODUCTIVITY_CHANGE_EVENT,
} from "../services/productivityBackgroundSync";

const isAndroid =
  Capacitor.isNativePlatform() &&
  Capacitor.getPlatform() === "android";

const sortNotes = (notes) =>
  [...notes].sort((a, b) => {
    const pinDifference =
      Number(Boolean(b.isPinned)) -
      Number(Boolean(a.isPinned));

    if (pinDifference !== 0) {
      return pinDifference;
    }

    return String(
      b.updatedAt || ""
    ).localeCompare(
      String(a.updatedAt || "")
    );
  });

export const NotesProvider = ({
  children,
}) => {
  const { user } = useAuth();

  const ownerId = String(
    user?._id || user?.id || ""
  );

  return (
    <AccountNotesProvider
      key={ownerId || "anonymous"}
      ownerId={ownerId}
    >
      {children}
    </AccountNotesProvider>
  );
};

function AccountNotesProvider({
  ownerId,
  children,
}) {
  const [notes, setNotes] = useState([]);

  const [loading, setLoading] = useState(
    Boolean(ownerId)
  );

  const [error, setError] = useState(null);

  const [syncing, setSyncing] =
    useState(false);

  const [syncError, setSyncError] =
    useState(false);

  const [pendingCount, setPendingCount] =
    useState(0);

  const mounted = useRef(false);

  const syncRunning = useRef(false);

  const lifecycle = useAppLifecycle();

  const {
    initialized,
    isOnline,
    isActive,
  } = lifecycle;


  const refreshLocalNotes = useCallback(
    async () => {
      if (!ownerId) return [];

      const token = getAuthToken();

      assertNoteSession(ownerId, token);

      const data = await getLocalNotes(
        ownerId
      );

      const pending = await getPendingNotes(
        ownerId
      );

      assertNoteSession(ownerId, token);

      if (mounted.current) {
        setNotes(data);

        setPendingCount(pending.length);
      }

      return data;
    },
    [ownerId]
  );

  
useEffect(() => {

  if (
    !ownerId ||
    !isAndroid
  ) {
    return;
  }

  const refresh = (event) => {

    if (

      event?.type === PRODUCTIVITY_CHANGE_EVENT &&
      event.detail?.ownerId !== ownerId

    ) {
      return;
    }

    void refreshLocalNotes()

      .then(() => {

        if (
          mounted.current &&

          event?.type === PRODUCTIVITY_CHANGE_EVENT
        ) {

          console.info(

            "[NotesContext] Native SQLite refresh completed"
          );
        }
      })

      .catch(() => {

        console.warn(

          "[NotesContext] Local refresh postponed"
        );
      });
  };


  window.addEventListener(

    "taskflow:android-resume",
    refresh
  );


  window.addEventListener(
    PRODUCTIVITY_CHANGE_EVENT,
    refresh
  );


  return () => {

    window.removeEventListener(
      "taskflow:android-resume",
      refresh
    );


    window.removeEventListener(

      PRODUCTIVITY_CHANGE_EVENT,
      refresh
    );
  };

}, [
  ownerId,
  refreshLocalNotes,
]);


  const syncNotes = useCallback(
    async () => {
      if (
        !ownerId ||
        !isAndroid ||
        !initialized ||
        !isOnline ||
        !isActive ||
        !mounted.current ||
        syncRunning.current
      ) {
        return;
      }

      const token = getAuthToken();

      if (!token) return;

      syncRunning.current = true;

      try {
        assertNoteSession(ownerId, token);

        setSyncing(true);

        const result =
          await synchronizeNotes(
            ownerId,
            token
          );

        await refreshLocalNotes();

        if (mounted.current) {
          setSyncError(
            result.deferred > 0
          );

          setError(null);
        }

      } catch (error) {
        console.warn(
          `[NotesContext] Sync postponed. ` +
          `Status: ${error.response?.status ?? "none"}, ` +
          `Code: ${error.code ?? "none"}, ` +
          `Type: ${error.name ?? "unknown"}, ` +
          `Reason: ${error.message ?? "unknown"}`
        );

        if (mounted.current) {
          setSyncError(true);
        }

      } finally {
        syncRunning.current = false;

        if (mounted.current) {
          setSyncing(false);
        }
      }
    },
    [
      ownerId,
      initialized,
      isOnline,
      isActive,
      refreshLocalNotes,
    ]
  );


  const loadNotes = useCallback(
    async () => {
      if (!ownerId) return;

      const token = getAuthToken();

      try {
        if (isAndroid) {
          await refreshLocalNotes();

        } else {
          const data = await noteRequest(
            ownerId,
            token,
            "GET",
            "/notes"
          );

          if (!Array.isArray(data)) {
            throw new Error(
              "Invalid notes response"
            );
          }

          if (mounted.current) {
            setNotes(sortNotes(data));
          }
        }

        if (mounted.current) {
          setError(null);
        }

      } catch (error) {
        console.warn(
          `[NotesContext] Load failed. ` +
          `Status: ${error.response?.status ?? "unknown"}`
        );

        if (mounted.current) {
          setError("Failed to load notes.");
        }

      } finally {
        if (mounted.current) {
          setLoading(false);
        }
      }
    },
    [ownerId, refreshLocalNotes]
  );


  useEffect(() => {
    mounted.current = true;

    const timer = ownerId
      ? setTimeout(() => {
          if (mounted.current) {
            void loadNotes();
          }
        }, 0)
      : null;

    return () => {
      mounted.current = false;

      if (timer !== null) {
        clearTimeout(timer);
      }
    };

  }, [ownerId, loadNotes]);


  useEffect(() => {
    if (
      !isAndroid ||
      !ownerId ||
      !initialized ||
      !isOnline ||
      !isActive
    ) {
      return;
    }

    let cancelled = false;

    const runSync = () => {
      if (
        !cancelled &&
        mounted.current
      ) {
        void syncNotes();
      }
    };

    const initialTimer = setTimeout(
      runSync,
      0
    );

    const retryTimer = setInterval(
      runSync,
      30000
    );

    return () => {
      cancelled = true;

      clearTimeout(initialTimer);
      clearInterval(retryTimer);
    };

  }, [
    ownerId,
    initialized,
    isOnline,
    isActive,
    syncNotes,
  ]);


  const addNote = useCallback(
    async (noteData) => {
      const token = getAuthToken();

      assertNoteSession(ownerId, token);

      const note = isAndroid
        ? await createLocalNote(
            ownerId,
            noteData
          )
        : await noteRequest(
            ownerId,
            token,
            "POST",
            "/notes",
            noteData
          );

      assertNoteSession(ownerId, token);

      if (isAndroid) {
        await refreshLocalNotes();

        void syncNotes();

      } else if (mounted.current) {
        setNotes((previous) =>
          sortNotes([
            note,
            ...previous,
          ])
        );
      }

      return note;
    },
    [
      ownerId,
      refreshLocalNotes,
      syncNotes,
    ]
  );


  const editNote = useCallback(
    async (id, noteData) => {
      const token = getAuthToken();

      assertNoteSession(ownerId, token);

      const updated = isAndroid
        ? await updateLocalNote(
            ownerId,
            id,
            noteData
          )
        : await noteRequest(
            ownerId,
            token,
            "PUT",
            `/notes/${encodeURIComponent(id)}`,
            noteData
          );

      assertNoteSession(ownerId, token);

      if (isAndroid) {
        await refreshLocalNotes();

        void syncNotes();

      } else if (mounted.current) {
        setNotes((previous) =>
          sortNotes(
            previous.map((note) =>
              note._id === id
                ? updated
                : note
            )
          )
        );
      }

      return updated;
    },
    [
      ownerId,
      refreshLocalNotes,
      syncNotes,
    ]
  );


  const removeNote = useCallback(
    async (id) => {
      const token = getAuthToken();

      assertNoteSession(ownerId, token);

      if (isAndroid) {
        await deleteLocalNote(
          ownerId,
          id
        );

        assertNoteSession(ownerId, token);

        await refreshLocalNotes();

        void syncNotes();

      } else {
        await noteRequest(
          ownerId,
          token,
          "DELETE",
          `/notes/${encodeURIComponent(id)}`
        );

        if (mounted.current) {
          setNotes((previous) =>
            previous.filter(
              (note) => note._id !== id
            )
          );
        }
      }
    },
    [
      ownerId,
      refreshLocalNotes,
      syncNotes,
    ]
  );


  const togglePin = (note) =>
    editNote(note._id, {
      isPinned: !note.isPinned,
    });


  const toggleFavorite = (note) =>
    editNote(note._id, {
      favorite: !note.favorite,
    });


  const toggleArchive = (note) =>
    editNote(note._id, {
      archived: !note.archived,
    });

  return (
    <NotesContext.Provider
      value={{
        notes,
        loading,
        error,

        syncing,
        syncError,
        pendingCount,

        isOffline: isAndroid && !isOnline,

        loadNotes,
        syncNotes,

        addNote,
        editNote,
        removeNote,

        togglePin,
        toggleFavorite,
        toggleArchive,
      }}
    >
      {children}
    </NotesContext.Provider>
  );
}
