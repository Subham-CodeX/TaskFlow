import {
  CapacitorSQLite,
  SQLiteConnection,
} from "@capacitor-community/sqlite";

import { Capacitor } from "@capacitor/core";

const crypto =
  globalThis.crypto;

const sqlite =
  new SQLiteConnection(
    CapacitorSQLite
  );

const DB_NAME =
  "taskflow_chat";

const DB_VERSION = 1;

let db = null;
let initialization = null;

const openDatabase =
  async () => {
    if (
      Capacitor.getPlatform() !==
      "android"
    ) {
      throw new Error(
        "Android SQLite storage can only be used on Android"
      );
    }

    if (db) {
      return db;
    }

    const consistency =
      await sqlite
        .checkConnectionsConsistency();

    const connected =
      await sqlite.isConnection(
        DB_NAME,
        false
      );

    if (
      consistency.result &&
      connected.result
    ) {
      db =
        await sqlite.retrieveConnection(
          DB_NAME,
          false
        );
    } else {
      db =
        await sqlite.createConnection(
          DB_NAME,
          false,
          "no-encryption",
          DB_VERSION,
          false
        );
    }

    await db.open();

    await db.execute(`
      CREATE TABLE IF NOT EXISTS messages (
        local_key TEXT PRIMARY KEY NOT NULL,

        owner_id TEXT NOT NULL,

        message_id TEXT,

        client_message_id TEXT NOT NULL,

        sender_id TEXT NOT NULL,

        receiver_id TEXT NOT NULL,

        text TEXT NOT NULL,

        reply_to TEXT,

        status TEXT NOT NULL DEFAULT 'pending',

        created_at TEXT NOT NULL,

        delivered_at TEXT,

        read_at TEXT,

        conversation_key TEXT NOT NULL,

        UNIQUE(owner_id, client_message_id)
      );
    `);


const messageColumns =
  await db.query(
    "PRAGMA table_info(messages);"
  );

const hasReplyColumn =
  (messageColumns.values || []).some(
    (column) =>
      column.name === "reply_to"
  );

if (!hasReplyColumn) {
  await db.execute(`
    ALTER TABLE messages
    ADD COLUMN reply_to TEXT;
  `);

  console.info(
    "[SQLite] Reply migration completed"
  );
}

    await db.execute(`
      CREATE INDEX IF NOT EXISTS
      idx_messages_conversation
      ON messages(
        owner_id,
        conversation_key,
        created_at
      );
    `);

    await db.execute(`CREATE INDEX IF NOT EXISTS idx_messages_page ON messages(owner_id, conversation_key, created_at, local_key);`);

    await db.execute(`
      CREATE INDEX IF NOT EXISTS
      idx_messages_pending
      ON messages(
        owner_id,
        status,
        sender_id
      );
    `);

    await db.execute(`
      CREATE INDEX IF NOT EXISTS
      idx_messages_message_id
      ON messages(
        owner_id,
        message_id
      );
    `);

    await db.execute(`
      CREATE TABLE IF NOT EXISTS sync_metadata (
        sync_key TEXT PRIMARY KEY NOT NULL,

        sync_value TEXT
      );
    `);


    await db.execute(`
      CREATE TABLE IF NOT EXISTS connected_users (
        owner_id TEXT NOT NULL,
        user_id TEXT NOT NULL,
        connection_id TEXT,
        name TEXT NOT NULL,
        profile_image TEXT,
        local_profile_image TEXT,
        role TEXT,
        bio TEXT,
        cached_at TEXT NOT NULL,

        PRIMARY KEY (owner_id, user_id)
      );
    `);

    await db.execute(`
      CREATE INDEX IF NOT EXISTS
      idx_connected_users_owner
      ON connected_users(owner_id, name);
    `);


    return db;
  };


const initializeDatabase = () => {
  if (!initialization) {
    initialization = openDatabase().catch(error => {
      db = null;
      initialization = null;
      throw error;
    });
  }
  return initialization;
};


const createConversationKey =
  (
    userA,
    userB
  ) => {
    const ids = [
      String(userA),
      String(userB),
    ].sort();

    return `${ids[0]}:${ids[1]}`;
  };


const normalizeMessage = (message, ownerId) => {
  const senderId = String(
    message.senderId ??
    message.sender_id ??
    ""
  );

  const receiverId = String(
    message.receiverId ??
    message.receiver_id ??
    ""
  );

  const messageId =
    message.messageId ??
    message.message_id ??
    message.id ??
    null;

  const clientMessageId =
    message.clientMessageId ??
    message.client_message_id ??
    null;

  // Never generate a new random ID for server history.
  const stableId =
    clientMessageId ||
    messageId;

  if (!stableId) {
    throw new Error(
      "Message requires clientMessageId or messageId"
    );
  }

  const text =
    message.text ??
    message.message ??
    "";

  const createdAt =
    message.createdAt ??
    message.created_at ??
    new Date().toISOString();

  const conversationKey =
    createConversationKey(
      ownerId,
      senderId === String(ownerId)
        ? receiverId
        : senderId
    );

  return {
    localKey: `${String(ownerId)}:${stableId}`,

    ownerId: String(ownerId),

    messageId,

    clientMessageId: clientMessageId || messageId,

    senderId,
    receiverId,

    text,

    replyTo: message.replyTo ?? null,

    status: message.status || "sent",

    createdAt,

    deliveredAt:
      message.deliveredAt ??
      message.delivered_at ??
      null,

    readAt:
      message.readAt ??
      message.read_at ??
      null,

    conversationKey,
  };
};


let writeTail = Promise.resolve();
const runWrite = (database, ...args) => {
  const result = writeTail.then(() => database.run(...args));
  writeTail = result.catch(() => {});
  return result;
};

const saveMessage =
  async (
    ownerId,
    message
  ) => {
    const database =
      await initializeDatabase();

    const normalized =
      normalizeMessage(
        message,
        ownerId
      );

    await runWrite(database,
      `

      INSERT INTO messages (
        local_key,
        owner_id,
        message_id,
        client_message_id,
        sender_id,
        receiver_id,
        text,
        reply_to,
        status,
        created_at,
        delivered_at,
        read_at,
        conversation_key
      )
      VALUES (
        ?, ?, ?, ?, ?, ?, ?,
        ?, ?, ?, ?, ?, ?
      )

      ON CONFLICT(local_key)
      DO UPDATE SET
        message_id = COALESCE(
          excluded.message_id,
          messages.message_id
        ),

        client_message_id = excluded.client_message_id,

        text = excluded.text,

        reply_to = COALESCE(
          excluded.reply_to,
          messages.reply_to
        ),

        status = CASE
          WHEN messages.status = 'read'
            OR excluded.status = 'read'
            THEN 'read'

          WHEN messages.status = 'delivered'
            OR excluded.status = 'delivered'
            THEN 'delivered'

          WHEN messages.status = 'sent'
            OR excluded.status = 'sent'
            THEN 'sent'

          ELSE excluded.status
        END,

        created_at = CASE WHEN excluded.message_id IS NOT NULL THEN excluded.created_at ELSE messages.created_at END,

        delivered_at = COALESCE(
          excluded.delivered_at,
          messages.delivered_at
        ),

        read_at = COALESCE(
          excluded.read_at,
          messages.read_at
        ),

        conversation_key = excluded.conversation_key,

        receiver_id = excluded.receiver_id,

        sender_id = excluded.sender_id

      `,
      [
        normalized.localKey,
        normalized.ownerId,
        normalized.messageId,
        normalized.clientMessageId,
        normalized.senderId,
        normalized.receiverId,
        normalized.text,
        normalized.replyTo
          ? JSON.stringify(normalized.replyTo)
          : null,
        normalized.status,
        normalized.createdAt,
        normalized.deliveredAt,
        normalized.readAt,
        normalized.conversationKey,
      ]
    );

    return normalized;
  };


const saveMessages = async (ownerId, messages) => {
  const results = [];
  for (const message of messages || []) {
    results.push(await saveMessage(ownerId, message));
  }
  return results;
};


const getMessagePage = async (ownerId, otherUserId, { before = null, limit = 50 } = {}) => {
  const database = await initializeDatabase();
  const args = [String(ownerId), createConversationKey(ownerId, otherUserId)];
  const boundary = before ? " AND (created_at < ? OR (created_at = ? AND local_key < ?))" : "";
  if (before) args.push(before.createdAt, before.createdAt, before.localKey);
  args.push(Math.max(1, Math.min(200, Number(limit) || 50)) + 1);
  const result = await database.query(`SELECT * FROM messages WHERE owner_id = ? AND conversation_key = ?${boundary} ORDER BY created_at DESC, local_key DESC LIMIT ?`, args);
  const rows = result.values || [];
  const size = args.at(-1) - 1;
  const messages = rows.slice(0, size).map(mapRow).reverse();
  return { messages, hasMore: rows.length > size, before: messages[0] ? { createdAt: messages[0].createdAt, localKey: messages[0].localKey } : before };
};

const getMessages =
  async (
    ownerId,
    otherUserId
  ) => {
    const database =
      await initializeDatabase();

    const conversationKey =
      createConversationKey(
        ownerId,
        otherUserId
      );

    const result =
      await database.query(
        `
        SELECT
          local_key,
          owner_id,
          message_id,
          client_message_id,
          sender_id,
          receiver_id,
          text,
          reply_to,
          status,
          created_at,
          delivered_at,
          read_at,
          conversation_key
        FROM messages
        WHERE owner_id = ?
          AND conversation_key = ?
        ORDER BY created_at ASC
        `,
        [
          String(ownerId),
          conversationKey,
        ]
      );

    return (
      result.values || []
    ).map(
      mapRow
    );
  };


const getPendingMessages =
  async (
    ownerId
  ) => {
    const database =
      await initializeDatabase();

    const result =
      await database.query(
        `
        SELECT
          local_key,
          owner_id,
          message_id,
          client_message_id,
          sender_id,
          receiver_id,
          text,
          reply_to,
          status,
          created_at,
          delivered_at,
          read_at,
          conversation_key
        FROM messages
        WHERE owner_id = ?
          AND sender_id = ?
          AND status IN ('pending', 'failed')
        ORDER BY created_at ASC
        `,
        [
          String(ownerId),
          String(ownerId),
        ]
      );

    return (
      result.values || []
    ).map(
      mapRow
    );
  };


const findByClientMessageId =
  async (
    ownerId,
    clientMessageId
  ) => {
    const database =
      await initializeDatabase();

    const result =
      await database.query(
        `
        SELECT *
        FROM messages
        WHERE owner_id = ?
          AND client_message_id = ?
        LIMIT 1
        `,
        [
          String(ownerId),
          clientMessageId,
        ]
      );

    if (
      !result.values ||
      result.values.length === 0
    ) {
      return null;
    }

    return mapRow(
      result.values[0]
    );
  };


const findByMessageId =
  async (
    ownerId,
    messageId
  ) => {
    const database =
      await initializeDatabase();

    const result =
      await database.query(
        `
        SELECT *
        FROM messages
        WHERE owner_id = ?
          AND message_id = ?
        LIMIT 1
        `,
        [
          String(ownerId),
          messageId,
        ]
      );

    if (
      !result.values ||
      result.values.length === 0
    ) {
      return null;
    }

    return mapRow(
      result.values[0]
    );
  };


const updateMessage =
  async (
    ownerId,
    message
  ) => {
    return saveMessage(
      ownerId,
      message
    );
  };


const getLastSync =
  async (
    ownerId,
    otherUserId
  ) => {
    const database =
      await initializeDatabase();

    const syncKey =
      `sync:${ownerId}:${otherUserId}`;

    const result =
      await database.query(
        `
        SELECT sync_value
        FROM sync_metadata
        WHERE sync_key = ?
        LIMIT 1
        `,
        [
          syncKey,
        ]
      );

    if (
      !result.values ||
      result.values.length === 0
    ) {
      return null;
    }

    return (
      result.values[0]
        .sync_value || null
    );
  };


const setLastSync =
  async (
    ownerId,
    otherUserId,
    value
  ) => {
    const database =
      await initializeDatabase();

    const syncKey =
      `sync:${ownerId}:${otherUserId}`;

    await runWrite(database,
      `
      INSERT INTO sync_metadata (
        sync_key,
        sync_value
      )
      VALUES (?, ?)
      ON CONFLICT(sync_key)
      DO UPDATE SET
        sync_value = excluded.sync_value
      `,
      [
        syncKey,
        value,
      ]
    );
  };


const clearUser =
  async (
    ownerId
  ) => {
    const database =
      await initializeDatabase();

    await runWrite(database,
      `
      DELETE FROM messages
      WHERE owner_id = ?
      `,
      [
        String(ownerId),
      ]
    );

    await runWrite(database,
      `
      DELETE FROM sync_metadata
      WHERE sync_key LIKE ?
      `,
      [
        `sync:${ownerId}:%`,
      ]
    );

    await runWrite(database,
      `
      DELETE FROM connected_users
      WHERE owner_id = ?
      `,
      [String(ownerId)]
    );
  };


const parseReplyTo = (value) => {
  if (!value) {
    return null;
  }

  try {
    const parsed =
      typeof value === "string"
        ? JSON.parse(value)
        : value;

    return (
      parsed &&
      typeof parsed === "object" &&
      !Array.isArray(parsed)
    )
      ? parsed
      : null;

  } catch (error) {
    console.warn(
      "[SQLite] Invalid reply metadata"
    );

    return null;
  }
};


const mapRow =
  (row) => ({
    localKey:
      row.local_key,

    ownerId:
      row.owner_id,

    messageId:
      row.message_id,

    clientMessageId:
      row.client_message_id,

    senderId:
      row.sender_id,

    receiverId:
      row.receiver_id,

    text:
      row.text,
    
    replyTo:
      parseReplyTo(row.reply_to),

    status:
      row.status,

    createdAt:
      row.created_at,

    deliveredAt:
      row.delivered_at,

    readAt:
      row.read_at,

    conversationKey:
      row.conversation_key,
  });

  const statusPriority = {
  pending: 0,
  failed: 0,
  sent: 1,
  delivered: 2,
  read: 3,
};

const mergeMessageStatus = (
  existingStatus,
  incomingStatus
) => {
  const existing =
    statusPriority[existingStatus] ?? 0;

  const incoming =
    statusPriority[incomingStatus] ?? 0;

  return incoming > existing
    ? incomingStatus
    : existingStatus;
};

const getCachedConnectedUsers = async (
  ownerId
) => {
  if (!ownerId) return [];

  const database =
    await initializeDatabase();

  const result = await database.query(
    `
      SELECT *
      FROM connected_users
      WHERE owner_id = ?
      ORDER BY name COLLATE NOCASE
    `,
    [String(ownerId)]
  );

  return (result.values || []).map(
    (row) => ({
      connectionId: row.connection_id,

      cachedAt: row.cached_at,

      user: {
        _id: row.user_id,

        name: row.name,

        profileImage:
          row.profile_image || "",

        localProfileImage:
          row.local_profile_image || "",

        role: row.role || "",

        bio: row.bio || "",
      },
    })
  );
};

const replaceCachedConnectedUsers = async (
  ownerId,
  connections
) => {
  if (
    !ownerId ||
    !Array.isArray(connections)
  ) {
    throw new Error(
      "Invalid contact cache payload"
    );
  }

  const database =
    await initializeDatabase();

  const owner = String(ownerId);

  const existingContacts =
  await getCachedConnectedUsers(owner);

  const existingContactsMap = new Map(
    existingContacts.map((connection) => [
      String(connection.user._id),
      connection.user,
    ])
  );

  const cachedAt =
    new Date().toISOString();

  const statements = [
    {
      statement: `
        DELETE FROM connected_users
        WHERE owner_id = ?
      `,

      values: [owner],
    },
  ];

  for (const connection of connections) {
    const user = connection?.user;

    const userId = String(
      user?._id || user?.id || ""
    );

    if (!userId || userId === owner) {
      continue;
    }

    const existingUser =
      existingContactsMap.get(userId);

    const localProfileImage =
      user.localProfileImage ||
      (
        existingUser &&
        existingUser.profileImage ===
          (user.profileImage || "")
          ? existingUser.localProfileImage
          : null
      ) ||
      null;

    statements.push({
      statement: `
        INSERT INTO connected_users (
          owner_id,
          user_id,
          connection_id,
          name,
          profile_image,
          local_profile_image,
          role,
          bio,
          cached_at
        )
        VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
      `,

      values: [
        owner,
        userId,
        String(
          connection.connectionId || userId
        ),
        user.name || "User",
        user.profileImage || null,
        localProfileImage,
        user.role || null,
        user.bio || null,
        cachedAt,
      ],
    });
  }

  // Share the existing SQLite write queue with message persistence.

  const operation = writeTail.then(
    () => database.executeSet(
      statements,
      true
    )
  );

  writeTail = operation.catch(() => {});

  await operation;

  return getCachedConnectedUsers(owner);
};


const updateCachedProfileImage = async (
  ownerId,
  userId,
  remoteImage,
  localImage
) => {
  const database =
    await initializeDatabase();

  await runWrite(
    database,
    `
      UPDATE connected_users
      SET local_profile_image = ?
      WHERE owner_id = ?
        AND user_id = ?
        AND profile_image = ?
    `,
    [
      localImage,
      String(ownerId),
      String(userId),
      remoteImage,
    ]
  );
};

const removeCachedConnectedUser = async (
  ownerId,
  userId
) => {
  const database =
    await initializeDatabase();

  await runWrite(
    database,
    `
      DELETE FROM connected_users
      WHERE owner_id = ?
        AND user_id = ?
    `,
    [
      String(ownerId),
      String(userId),
    ]
  );
};


export {
  initializeDatabase,
  saveMessage,
  saveMessages,
  getMessages,
  getMessagePage,
  getPendingMessages,
  updateMessage,
  findByClientMessageId,
  findByMessageId,
  getLastSync,
  setLastSync,
  clearUser,
  createConversationKey,
  mergeMessageStatus,
  getCachedConnectedUsers,
  replaceCachedConnectedUsers,
  updateCachedProfileImage,
  removeCachedConnectedUser,
};