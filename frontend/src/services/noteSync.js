import axios from "axios";

import {
  getCachedSession,
  getAuthToken,
  invalidateSession,
} from "./sessionStorage";

import {
  getPendingNotes,
  acknowledgeNote,
  mergeServerNotes,
} from "./noteStorage/androidNoteStorage";

import {
  withProductivitySyncLock,
} from "./productivityBackgroundSync";

const API_URL =
  `${import.meta.env.VITE_API_URL}/api`;

const activeSyncs = new Map();


export const assertNoteSession = (
  ownerId,
  token
) => {
  const session = getCachedSession();

  if (
    !session ||
    !token ||
    String(session.userId) !== ownerId ||
    session.token !== token ||
    getAuthToken() !== token
  ) {
    throw new Error(
      "Note session changed"
    );
  }
};


export const noteRequest = async (
  ownerId,
  token,
  method,
  path,
  data
) => {
  assertNoteSession(ownerId, token);

  try {
    const response = await axios({
      baseURL: API_URL,

      url: path,
      method,
      data,

      timeout: 20000,

      headers: {
        Authorization: `Bearer ${token}`,
      },
    });

    assertNoteSession(ownerId, token);

    return response.data;

  } catch (error) {
    if (error.response?.status === 401) {
      invalidateSession(token);
    }

    throw error;
  }
};


const getWritableFields = (note) => ({
  title: note.title || "",
  content: note.content,
  color: note.color || "#FFF9C4",

  isPinned: Boolean(note.isPinned),
  archived: Boolean(note.archived),
  favorite: Boolean(note.favorite),
});

const validateServerNote = (
  note,
  ownerId,
  noteId
) => {
  if (
    String(note?._id) !== noteId ||
    String(note?.userId) !== ownerId
  ) {
    throw new Error(
      "Invalid synchronized note"
    );
  }
};


const performSync = async (
  ownerId,
  token
) => {
  assertNoteSession(ownerId, token);

  const pending = await getPendingNotes(
    ownerId
  );

  let synchronized = 0;
  let deferred = 0;

  console.info(
    `[NoteSync] Pending notes: ${pending.length}`
  );

  for (const row of pending) {
    assertNoteSession(ownerId, token);

    const path =
      `/notes/${encodeURIComponent(row.note_id)}`;

    try {
      if (row.deleted) {
        try {
          await noteRequest(
            ownerId,
            token,
            "DELETE",
            path
          );

        } catch (error) {
          if (error.response?.status !== 404) {
            throw error;
          }
        }

        assertNoteSession(ownerId, token);

        await acknowledgeNote(
          ownerId,
          row,
          null
        );

      } else {
        const note = JSON.parse(
          row.payload
        );

        const data = getWritableFields(
          note
        );

        if (row.needs_create) {
          const created = await noteRequest(
            ownerId,
            token,
            "POST",
            "/notes",
            {
              ...data,
              clientNoteId: row.note_id,
            }
          );

          validateServerNote(
            created,
            ownerId,
            row.note_id
          );
        }


        const updated = await noteRequest(
          ownerId,
          token,
          "PUT",
          path,
          data
        );

        validateServerNote(
          updated,
          ownerId,
          row.note_id
        );

        assertNoteSession(ownerId, token);

        await acknowledgeNote(
          ownerId,
          row,
          updated
        );
      }

      synchronized++;

    } catch (error) {
      assertNoteSession(ownerId, token);

      const status =
        error.response?.status;

      console.warn(
        `[NoteSync] Note deferred. ` +
        `Status: ${status ?? "unknown"}, ` +
        `Code: ${error.code ?? "unknown"}`
      );

      if (
        !status ||
        status === 401 ||
        status === 408 ||
        status === 429 ||
        status >= 500
      ) {
        throw error;
      }

      deferred++;
    }
  }

  const serverNotes = await noteRequest(
    ownerId,
    token,
    "GET",
    "/notes"
  );

  assertNoteSession(ownerId, token);

  await mergeServerNotes(
    ownerId,
    serverNotes
  );

  const remaining = await getPendingNotes(
    ownerId
  );

  console.info(
    `[NoteSync] Synchronization completed. ` +
    `Synced: ${synchronized}, ` +
    `Deferred: ${deferred}, ` +
    `Remaining: ${remaining.length}`
  );

  return {
    synchronized,
    deferred,
    remaining: remaining.length,
  };
};


export const synchronizeNotes = (
  ownerId,
  token
) => {
  const existing = activeSyncs.get(
    ownerId
  );

  if (existing) {
    return existing;
  }

  const operation = withProductivitySyncLock(
    ownerId,

    () => performSync(
      ownerId,
      token
    ),

    () => assertNoteSession(
      ownerId,
      token
    )
  ).finally(() => {
    if (
      activeSyncs.get(ownerId) === operation
    ) {
      activeSyncs.delete(ownerId);
    }
  });

  activeSyncs.set(ownerId, operation);

  return operation;
};
