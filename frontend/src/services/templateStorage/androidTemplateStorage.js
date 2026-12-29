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

const DB_NAME = "taskflow_templates";

let initialization = null;

let storageQueue = Promise.resolve();


const openDatabase = async () => {
  if (
    Capacitor.getPlatform() !== "android" ||
    !Capacitor.isNativePlatform()
  ) {
    throw new Error(
      "Android SQLite required"
    );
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
    CREATE TABLE IF NOT EXISTS templates (
      owner_id TEXT NOT NULL,
      template_id TEXT NOT NULL,
      payload TEXT NOT NULL,

      revision INTEGER NOT NULL DEFAULT 0,
      dirty INTEGER NOT NULL DEFAULT 0,
      deleted INTEGER NOT NULL DEFAULT 0,
      needs_create INTEGER NOT NULL DEFAULT 0,

      PRIMARY KEY (owner_id, template_id)
    );

    CREATE INDEX IF NOT EXISTS
      idx_templates_pending
    ON templates(owner_id, dirty);
  `);

  console.info(
    "[TemplateSQLite] Database ready"
  );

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
    throw new Error(
      "Invalid template owner"
    );
  }
};

const TEMPLATE_FIELDS = [
  "title",
  "description",
  "category",
  "priority",
  "date",
  "startTime",
  "endTime",
];

const cleanTemplateData = (data) => {
  const result = {};

  for (const field of TEMPLATE_FIELDS) {
    if (typeof data[field] === "string") {
      result[field] = data[field];
    }
  }

  if (result.title !== undefined) {
    result.title = result.title.trim();

    if (!result.title) {
      throw new Error(
        "Template title is required"
      );
    }
  }

  if (
    result.category !== undefined &&
    ![
      "Work",
      "Study",
      "Health",
      "Personal",
    ].includes(result.category)
  ) {
    throw new Error(
      "Invalid template category"
    );
  }

  if (
    result.priority !== undefined &&
    ![
      "High",
      "Medium",
      "Low",
    ].includes(result.priority)
  ) {
    throw new Error(
      "Invalid template priority"
    );
  }

  return result;
};

const generateTemplateId = () => {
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
  templateId
) => {
  const result = await db.query(
    `SELECT * FROM templates
     WHERE owner_id = ?
     AND template_id = ?`,
    [ownerId, templateId]
  );

  return result.values?.[0] || null;
};

const normalizeTemplate = (template) => ({
  ...template,

  category: template.category || "Work",
  priority: template.priority || "High",

  description: template.description || "",
  date: template.date || "",
  startTime: template.startTime || "",
  endTime: template.endTime || "",

  completed: false,
  isTemplate: true,
});


export const getLocalTemplates = (ownerId) =>
  withDatabase(async (db) => {
    validateOwner(ownerId);

    const result = await db.query(
      `SELECT payload, dirty
       FROM templates
       WHERE owner_id = ?
       AND deleted = 0`,
      [ownerId]
    );

    return (result.values || [])
      .map((row) => ({
        ...normalizeTemplate(
          JSON.parse(row.payload)
        ),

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


export const getLocalTemplate = (
  ownerId,
  templateId
) =>
  withDatabase(async (db) => {
    validateOwner(ownerId);

    const row = await readRow(
      db,
      ownerId,
      templateId
    );

    if (!row || row.deleted) {
      return null;
    }

    return normalizeTemplate(
      JSON.parse(row.payload)
    );
  });


export const createLocalTemplate = (
  ownerId,
  templateData
) =>
  withDatabase(async (db) => {
    validateOwner(ownerId);

    const data = cleanTemplateData(
      templateData
    );

    if (!data.title) {
      throw new Error(
        "Template title is required"
      );
    }

    const now = new Date().toISOString();

    const template = normalizeTemplate({
      ...data,

      _id: generateTemplateId(),

      userId: ownerId,

      createdAt: now,
      updatedAt: now,
    });

    await db.run(
      `INSERT INTO templates (
        owner_id,
        template_id,
        payload,
        revision,
        dirty,
        deleted,
        needs_create
      )
      VALUES (?, ?, ?, 1, 1, 0, 1)`,
      [
        ownerId,
        template._id,
        JSON.stringify(template),
      ]
    );

    console.info(
      "[TemplateSQLite] Template created"
    );

    await scheduleProductivitySync(ownerId);

    return {
      ...template,
      syncStatus: "pending",
    };
  });


export const updateLocalTemplate = (
  ownerId,
  templateId,
  changes
) =>
  withDatabase(async (db) => {
    validateOwner(ownerId);

    const row = await readRow(
      db,
      ownerId,
      templateId
    );

    if (!row || row.deleted) {
      throw new Error(
        "Template not found"
      );
    }

    const template = normalizeTemplate({
      ...JSON.parse(row.payload),

      ...cleanTemplateData(changes),

      updatedAt: new Date().toISOString(),
    });

    await db.run(
      `UPDATE templates
       SET payload = ?,
           revision = revision + 1,
           dirty = 1
       WHERE owner_id = ?
       AND template_id = ?`,
      [
        JSON.stringify(template),
        ownerId,
        templateId,
      ]
    );

    console.info(
      "[TemplateSQLite] Template updated"
    );

    await scheduleProductivitySync(ownerId);

    return {
      ...template,
      syncStatus: "pending",
    };
  });


export const deleteLocalTemplate = (
  ownerId,
  templateId
) =>
  withDatabase(async (db) => {
    validateOwner(ownerId);

    await db.run(
      `UPDATE templates
       SET deleted = 1,
           dirty = 1,
           revision = revision + 1
       WHERE owner_id = ?
       AND template_id = ?
       AND deleted = 0`,
      [
        ownerId,
        templateId,
      ]
    );

    console.info(
      "[TemplateSQLite] Template deleted"
    );

    await scheduleProductivitySync(ownerId);
  });


export const getPendingTemplates = (
  ownerId
) =>
  withDatabase(async (db) => {
    validateOwner(ownerId);

    const result = await db.query(
      `SELECT *
       FROM templates
       WHERE owner_id = ?
       AND dirty = 1
       ORDER BY template_id`,
      [ownerId]
    );

    return result.values || [];
  });


export const acknowledgeTemplate = (
  ownerId,
  row,
  serverTemplate
) =>
  withDatabase(async (db) => {
    validateOwner(ownerId);

    if (row.deleted) {
      await db.run(
        `DELETE FROM templates
         WHERE owner_id = ?
         AND template_id = ?
         AND revision = ?
         AND deleted = 1`,
        [
          ownerId,
          row.template_id,
          row.revision,
        ]
      );

      return;
    }


    await db.run(
      `UPDATE templates
       SET payload = ?,
           dirty = 0,
           needs_create = 0
       WHERE owner_id = ?
       AND template_id = ?
       AND revision = ?
       AND deleted = 0`,
      [
        JSON.stringify(
          normalizeTemplate(serverTemplate)
        ),
        ownerId,
        row.template_id,
        row.revision,
      ]
    );
  });


export const mergeServerTemplates = (
  ownerId,
  serverTemplates
) =>
  withDatabase(async (db) => {
    validateOwner(ownerId);

    if (!Array.isArray(serverTemplates)) {
      throw new Error(
        "Invalid template response"
      );
    }

    const serverIds = new Set();

    const statements = [];

    for (const template of serverTemplates) {
      if (
        !template?._id ||
        !/^[a-f0-9]{24}$/i.test(
          String(template._id)
        ) ||
        String(template.userId) !== ownerId ||
        template.isTemplate !== true
      ) {
        throw new Error(
          "Invalid server template ownership"
        );
      }

      const templateId = String(
        template._id
      );

      serverIds.add(templateId);

      statements.push({
        statement: `
          INSERT INTO templates (
            owner_id,
            template_id,
            payload,
            revision,
            dirty,
            deleted,
            needs_create
          )
          VALUES (?, ?, ?, 0, 0, 0, 0)

          ON CONFLICT(owner_id, template_id)
          DO UPDATE SET
            payload = excluded.payload

          WHERE templates.dirty = 0
        `,

        values: [
          ownerId,
          templateId,
          JSON.stringify(
            normalizeTemplate(template)
          ),
        ],
      });
    }


    const local = await db.query(
      `SELECT template_id
       FROM templates
       WHERE owner_id = ?
       AND dirty = 0`,
      [ownerId]
    );

    for (const row of local.values || []) {
      if (!serverIds.has(row.template_id)) {
        statements.push({
          statement: `
            DELETE FROM templates
            WHERE owner_id = ?
            AND template_id = ?
            AND dirty = 0
          `,

          values: [
            ownerId,
            row.template_id,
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
      "[TemplateSQLite] Server snapshot merged"
    );
  });
