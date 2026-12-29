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

const DB_NAME = "taskflow_tasks";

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
    CREATE TABLE IF NOT EXISTS tasks (
      owner_id TEXT NOT NULL,
      task_id TEXT NOT NULL,
      payload TEXT NOT NULL,
      revision INTEGER NOT NULL DEFAULT 0,
      dirty INTEGER NOT NULL DEFAULT 0,
      deleted INTEGER NOT NULL DEFAULT 0,
      needs_create INTEGER NOT NULL DEFAULT 0,

      PRIMARY KEY (owner_id, task_id)
    );

    CREATE INDEX IF NOT EXISTS
      idx_tasks_pending
    ON tasks(owner_id, dirty);
  `);

  console.info("[TaskSQLite] Database ready");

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
    throw new Error("Invalid task owner");
  }
};

const TASK_FIELDS = [
  "title",
  "description",
  "category",
  "priority",
  "date",
  "startTime",
  "endTime",
];

const cleanTaskData = (data) => {
  const result = {};

  for (const field of TASK_FIELDS) {
    if (typeof data[field] === "string") {
      result[field] = data[field];
    }
  }

  if (typeof data.completed === "boolean") {
    result.completed = data.completed;
  }

  if (result.title !== undefined) {
    result.title = result.title.trim();

    if (!result.title) {
      throw new Error("Task title is required");
    }
  }

  return result;
};

const generateTaskId = () => {
  const bytes = new Uint8Array(12);

  globalThis.crypto.getRandomValues(bytes);

  return Array.from(bytes)
    .map((byte) =>
      byte.toString(16).padStart(2, "0")
    )
    .join("");
};

const readRow = async (
  db,
  ownerId,
  taskId
) => {
  const result = await db.query(
    `SELECT * FROM tasks
     WHERE owner_id = ?
     AND task_id = ?`,
    [ownerId, taskId]
  );

  return result.values?.[0] || null;
};

export const getLocalTasks = (ownerId) =>
  withDatabase(async (db) => {
    validateOwner(ownerId);

    const result = await db.query(
      `SELECT payload, dirty
       FROM tasks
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
      .sort((a, b) =>
        String(b.createdAt || "")
          .localeCompare(
            String(a.createdAt || "")
          )
      );
  });

export const createLocalTask = (
  ownerId,
  taskData
) =>
  withDatabase(async (db) => {
    validateOwner(ownerId);

    const now = new Date().toISOString();

    const data = cleanTaskData(taskData);

    if (!data.title) {
      throw new Error("Task title is required");
    }

    const task = {
      ...data,

      _id: generateTaskId(),
      userId: ownerId,

      completed: false,
      isTemplate: false,

      createdAt: now,
      updatedAt: now,
    };

    await db.run(
      `INSERT INTO tasks (
        owner_id,
        task_id,
        payload,
        revision,
        dirty,
        deleted,
        needs_create
      )
      VALUES (?, ?, ?, 1, 1, 0, 1)`,
      [
        ownerId,
        task._id,
        JSON.stringify(task),
      ]
    );

    console.info("[TaskSQLite] Task created");
    await scheduleProductivitySync(ownerId);

    return {
      ...task,
      syncStatus: "pending",
    };
  });

export const updateLocalTask = (
  ownerId,
  taskId,
  changes
) =>
  withDatabase(async (db) => {
    validateOwner(ownerId);

    const row = await readRow(
      db,
      ownerId,
      taskId
    );

    if (!row || row.deleted) {
      throw new Error("Task not found");
    }

    const task = {
      ...JSON.parse(row.payload),

      ...cleanTaskData(changes),

      updatedAt: new Date().toISOString(),
    };

    await db.run(
      `UPDATE tasks
       SET payload = ?,
           revision = revision + 1,
           dirty = 1
       WHERE owner_id = ?
       AND task_id = ?`,
      [
        JSON.stringify(task),
        ownerId,
        taskId,
      ]
    );

    console.info("[TaskSQLite] Task updated");
    await scheduleProductivitySync(ownerId);

    return {
      ...task,
      syncStatus: "pending",
    };
  });

export const deleteLocalTask = (
  ownerId,
  taskId
) =>
  withDatabase(async (db) => {
    validateOwner(ownerId);

    // Keep a tombstone until the server
    // acknowledges the deletion.

    await db.run(
      `UPDATE tasks
       SET deleted = 1,
           dirty = 1,
           revision = revision + 1
       WHERE owner_id = ?
       AND task_id = ?`,
      [ownerId, taskId]
    );

    console.info("[TaskSQLite] Task deleted");
    await scheduleProductivitySync(ownerId);
  });

export const getPendingTasks = (ownerId) =>
  withDatabase(async (db) => {
    validateOwner(ownerId);

    const result = await db.query(
      `SELECT *
       FROM tasks
       WHERE owner_id = ?
       AND dirty = 1
       ORDER BY task_id`,
      [ownerId]
    );

    return result.values || [];
  });

export const acknowledgeTask = (
  ownerId,
  row,
  serverTask
) =>
  withDatabase(async (db) => {
    validateOwner(ownerId);

    if (row.deleted) {
      await db.run(
        `DELETE FROM tasks
         WHERE owner_id = ?
         AND task_id = ?
         AND revision = ?
         AND deleted = 1`,
        [
          ownerId,
          row.task_id,
          row.revision,
        ]
      );

      return;
    }

    // Do not overwrite newer offline edits.

    await db.run(
      `UPDATE tasks
       SET payload = ?,
           dirty = 0,
           needs_create = 0
       WHERE owner_id = ?
       AND task_id = ?
       AND revision = ?
       AND deleted = 0`,
      [
        JSON.stringify(serverTask),
        ownerId,
        row.task_id,
        row.revision,
      ]
    );
  });

export const mergeServerTasks = (
  ownerId,
  serverTasks
) =>
  withDatabase(async (db) => {
    validateOwner(ownerId);

    if (!Array.isArray(serverTasks)) {
      throw new Error("Invalid task response");
    }

    const serverIds = new Set();

    const statements = [];

    for (const task of serverTasks) {
      if (
        !task?._id ||
        String(task.userId) !== ownerId ||
        task.isTemplate
      ) {
        throw new Error(
          "Invalid server task ownership"
        );
      }

      serverIds.add(String(task._id));

      statements.push({
        statement: `
          INSERT INTO tasks (
            owner_id,
            task_id,
            payload,
            revision,
            dirty,
            deleted,
            needs_create
          )
          VALUES (?, ?, ?, 0, 0, 0, 0)

          ON CONFLICT(owner_id, task_id)
          DO UPDATE SET
            payload = excluded.payload

          WHERE tasks.dirty = 0
        `,

        values: [
          ownerId,
          String(task._id),
          JSON.stringify(task),
        ],
      });
    }

    const local = await db.query(
      `SELECT task_id
       FROM tasks
       WHERE owner_id = ?
       AND dirty = 0`,
      [ownerId]
    );


    for (const row of local.values || []) {
      if (!serverIds.has(row.task_id)) {
        statements.push({
          statement: `
            DELETE FROM tasks
            WHERE owner_id = ?
            AND task_id = ?
            AND dirty = 0
          `,

          values: [
            ownerId,
            row.task_id,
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
      "[TaskSQLite] Server snapshot merged"
    );
  });
