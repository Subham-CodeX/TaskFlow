import {
  CapacitorSQLite,
  SQLiteConnection,
} from "@capacitor-community/sqlite";

import { Capacitor } from "@capacitor/core";

import {
  scheduleProductivitySync,
} from "../productivityBackgroundSync";

const sqlite = new SQLiteConnection(
  CapacitorSQLite
);

const DB_NAME = "taskflow_notes";

let initialization = null;
let storageQueue = Promise.resolve();


const openDatabase = async () => {
  if (
    Capacitor.getPlatform() !== "android" ||
    !Capacitor.isNativePlatform()
  ) {
    throw new Error("Android SQLite required");
  }

  const connected = await sqlite.isConnection(
    DB_NAME,
    false
  );

  const db = connected.result
    ? await sqlite.retrieveConnection(
        DB_NAME,
        false
      )
    : await sqlite.createConnection(
        DB_NAME,
        false,
        "no-encryption",
        1,
        false
      );

  const opened = await db.isDBOpen();

  if (!opened.result) {
    await db.open();
  }

  await db.execute(`
    CREATE TABLE IF NOT EXISTS notes (
      owner_id TEXT NOT NULL,
      note_id TEXT NOT NULL,
      payload TEXT NOT NULL,

      revision INTEGER NOT NULL DEFAULT 0,
      dirty INTEGER NOT NULL DEFAULT 0,
      deleted INTEGER NOT NULL DEFAULT 0,
      needs_create INTEGER NOT NULL DEFAULT 0,

      PRIMARY KEY (owner_id, note_id)
    );

    CREATE INDEX IF NOT EXISTS
      idx_notes_pending
    ON notes(owner_id, dirty);
  `);

  console.info("[NoteSQLite] Database ready");

  return db;
};

const getDatabase = () => {
  if (!initialization) {
    initialization = openDatabase().catch(
      (error) => {
        initialization = null;
        throw error;
      }
    );
  }

  return initialization;
};


const withDatabase = (operation) => {
  const result = storageQueue.then(
    async () => {
      const db = await getDatabase();

      return operation(db);
    }
  );

  storageQueue = result.catch(() => {});

  return result;
};


const validateOwner = (ownerId) => {
  if (
    typeof ownerId !== "string" ||
    !/^[a-f0-9]{24}$/i.test(ownerId)
  ) {
    throw new Error("Invalid note owner");
  }
};

const generateNoteId = () => {
  const bytes = new Uint8Array(12);

  globalThis.crypto.getRandomValues(bytes);

  return Array.from(bytes)
    .map((byte) =>
      byte.toString(16).padStart(2, "0")
    )
    .join("");
};

const cleanNoteData = (data) => {
  const result = {};

  const stringFields = [
    "title",
    "content",
    "color",
  ];

  const booleanFields = [
    "isPinned",
    "archived",
    "favorite",
  ];

  for (const field of stringFields) {
    if (typeof data[field] === "string") {
      result[field] = data[field].trim();
    }
  }

  for (const field of booleanFields) {
    if (typeof data[field] === "boolean") {
      result[field] = data[field];
    }
  }

  if (
    result.content !== undefined &&
    !result.content
  ) {
    throw new Error(
      "Note content is required"
    );
  }

  return result;
};

const readRow = async (
  db,
  ownerId,
  noteId
) => {
  const result = await db.query(
    `SELECT * FROM notes
     WHERE owner_id = ?
     AND note_id = ?`,
    [ownerId, noteId]
  );

  return result.values?.[0] || null;
};


export const getLocalNotes = (ownerId) =>
  withDatabase(async (db) => {
    validateOwner(ownerId);

    const result = await db.query(
      `SELECT payload, dirty
       FROM notes
       WHERE owner_id = ?
       AND deleted = 0`,
      [ownerId]
    );

    return (result.values || [])
      .map((row) => ({
        ...JSON.parse(row.payload),

        syncStatus: row.dirty
          ? "pending"
          : "synced",
      }))
      .sort((a, b) => {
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
  });


export const createLocalNote = (
  ownerId,
  noteData
) =>
  withDatabase(async (db) => {
    validateOwner(ownerId);

    const data = cleanNoteData(noteData);

    if (!data.content) {
      throw new Error(
        "Note content is required"
      );
    }

    const now = new Date().toISOString();

    const note = {
      title: "",
      content: "",
      color: "#FFF9C4",

      isPinned: false,
      archived: false,
      favorite: false,

      ...data,

      _id: generateNoteId(),
      userId: ownerId,

      createdAt: now,
      updatedAt: now,
    };

    await db.run(
      `INSERT INTO notes (
        owner_id,
        note_id,
        payload,
        revision,
        dirty,
        deleted,
        needs_create
      )
      VALUES (?, ?, ?, 1, 1, 0, 1)`,
      [
        ownerId,
        note._id,
        JSON.stringify(note),
      ]
    );

    console.info(
      "[NoteSQLite] Note created"
    );

    await scheduleProductivitySync(ownerId);

    return {
      ...note,
      syncStatus: "pending",
    };
  });


export const updateLocalNote = (
  ownerId,
  noteId,
  changes
) =>
  withDatabase(async (db) => {
    validateOwner(ownerId);

    const row = await readRow(
      db,
      ownerId,
      noteId
    );

    if (!row || row.deleted) {
      throw new Error("Note not found");
    }

    const previous = JSON.parse(
      row.payload
    );

    const data = cleanNoteData(changes);

    const changed = Object.keys(data)
      .some(
        (field) =>
          previous[field] !== data[field]
      );


    if (!changed) {
      return {
        ...previous,

        syncStatus: row.dirty
          ? "pending"
          : "synced",
      };
    }

    const note = {
      ...previous,
      ...data,

      updatedAt: new Date().toISOString(),
    };

    await db.run(
      `UPDATE notes
       SET payload = ?,
           revision = revision + 1,
           dirty = 1
       WHERE owner_id = ?
       AND note_id = ?`,
      [
        JSON.stringify(note),
        ownerId,
        noteId,
      ]
    );

    console.info(
      "[NoteSQLite] Note updated"
    );

    await scheduleProductivitySync(ownerId);

    return {
      ...note,
      syncStatus: "pending",
    };
  });


export const deleteLocalNote = (
  ownerId,
  noteId
) =>
  withDatabase(async (db) => {
    validateOwner(ownerId);

    await db.run(
      `UPDATE notes
       SET deleted = 1,
           dirty = 1,
           revision = revision + 1
       WHERE owner_id = ?
       AND note_id = ?
       AND deleted = 0`,
      [ownerId, noteId]
    );

    console.info(
      "[NoteSQLite] Note deleted"
    );

    await scheduleProductivitySync(ownerId);
  });


export const getPendingNotes = (ownerId) =>
  withDatabase(async (db) => {
    validateOwner(ownerId);

    const result = await db.query(
      `SELECT *
       FROM notes
       WHERE owner_id = ?
       AND dirty = 1
       ORDER BY note_id`,
      [ownerId]
    );

    return result.values || [];
  });


export const acknowledgeNote = (
  ownerId,
  row,
  serverNote
) =>
  withDatabase(async (db) => {
    validateOwner(ownerId);

    if (row.deleted) {
      await db.run(
        `DELETE FROM notes
         WHERE owner_id = ?
         AND note_id = ?
         AND revision = ?
         AND deleted = 1`,
        [
          ownerId,
          row.note_id,
          row.revision,
        ]
      );

      return;
    }

    await db.run(
      `UPDATE notes
       SET payload = ?,
           dirty = 0,
           needs_create = 0
       WHERE owner_id = ?
       AND note_id = ?
       AND revision = ?
       AND deleted = 0`,
      [
        JSON.stringify(serverNote),
        ownerId,
        row.note_id,
        row.revision,
      ]
    );
  });


export const mergeServerNotes = (
  ownerId,
  serverNotes
) =>
  withDatabase(async (db) => {
    validateOwner(ownerId);

    if (!Array.isArray(serverNotes)) {
      throw new Error(
        "Invalid notes response"
      );
    }

    const serverIds = new Set();

    const statements = [];

    for (const note of serverNotes) {
      if (
        !note?._id ||
        String(note.userId) !== ownerId
      ) {
        throw new Error(
          "Invalid server note ownership"
        );
      }

      serverIds.add(String(note._id));

      statements.push({
        statement: `
          INSERT INTO notes (
            owner_id,
            note_id,
            payload,
            revision,
            dirty,
            deleted,
            needs_create
          )
          VALUES (?, ?, ?, 0, 0, 0, 0)

          ON CONFLICT(owner_id, note_id)
          DO UPDATE SET
            payload = excluded.payload

          WHERE notes.dirty = 0
        `,

        values: [
          ownerId,
          String(note._id),
          JSON.stringify(note),
        ],
      });
    }

    const local = await db.query(
      `SELECT note_id
       FROM notes
       WHERE owner_id = ?
       AND dirty = 0`,
      [ownerId]
    );


    for (const row of local.values || []) {
      if (!serverIds.has(row.note_id)) {
        statements.push({
          statement: `
            DELETE FROM notes
            WHERE owner_id = ?
            AND note_id = ?
            AND dirty = 0
          `,

          values: [
            ownerId,
            row.note_id,
          ],
        });
      }
    }

    if (statements.length > 0) {
      await db.executeSet(
        statements,
        true
      );
    }

    console.info(
      "[NoteSQLite] Server snapshot merged"
    );
  });
