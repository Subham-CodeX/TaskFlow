import {
  getSQLiteDatabase,
} from "../sqlite/sqliteConnectionManager";

const DB_NAME = "taskflow_chat";

const DB_VERSION = 1;

const initializeSchema = async (db) => {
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

  const messageColumns = await db.query(
    "PRAGMA table_info(messages);"
  );

  const hasReplyColumn = (
    messageColumns.values || []
  ).some(
    (column) => column.name === "reply_to"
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

  const deletionColumns = await db.query(
    "PRAGMA table_info(messages);"
  );

  const existingColumns = new Set(
    (deletionColumns.values || []).map(
      (column) => column.name
    )
  );

  if (!existingColumns.has("deleted_for_me")) {
    await db.execute(`
      ALTER TABLE messages
      ADD COLUMN deleted_for_me
      INTEGER NOT NULL DEFAULT 0;
    `);
  }

  if (!existingColumns.has("deleted_for_everyone")) {
    await db.execute(`
      ALTER TABLE messages
      ADD COLUMN deleted_for_everyone
      INTEGER NOT NULL DEFAULT 0;
    `);
  }

  if (!existingColumns.has("deleted_at")) {
    await db.execute(`
      ALTER TABLE messages
      ADD COLUMN deleted_at TEXT;
    `);
  }

  await db.execute(`
    CREATE TABLE IF NOT EXISTS message_deletion_outbox (
      owner_id TEXT NOT NULL,

      client_message_id TEXT NOT NULL,

      other_user_id TEXT NOT NULL,

      sender_id TEXT NOT NULL,

      mode TEXT NOT NULL
        CHECK(mode IN ('me', 'everyone')),

      requested_at TEXT NOT NULL,

      PRIMARY KEY (
        owner_id,
        client_message_id,
        mode
      )
    );

    CREATE INDEX IF NOT EXISTS
      idx_message_deletion_pending

    ON message_deletion_outbox(
      owner_id,
      requested_at
    );

    CREATE INDEX IF NOT EXISTS
      idx_messages_visible

    ON messages(
      owner_id,
      conversation_key,
      deleted_for_me,
      created_at
    );
  `);

  console.info(
    "[ChatSQLite] Deletion schema ready"
  );

  await db.execute(`
    CREATE INDEX IF NOT EXISTS
      idx_messages_conversation
    ON messages(
      owner_id,
      conversation_key,
      created_at
    );
  `);

  await db.execute(`
    CREATE INDEX IF NOT EXISTS
      idx_messages_page
    ON messages(
      owner_id,
      conversation_key,
      created_at,
      local_key
    );
  `);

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
    ON connected_users(
      owner_id,
      name
    );
  `);

  console.info(
    "[ChatSQLite] Database ready"
  );
};

const initializeDatabase = () =>
  getSQLiteDatabase({
    databaseName: DB_NAME,
    version: DB_VERSION,
    initializeSchema,
  });

const createConversationKey = (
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


  const deletedForMe =
    message.deletedForMe === true ||

    message.deleted_for_me === 1 ||

    (
      Array.isArray(message.deletedFor) &&

      message.deletedFor.some(
        (id) => String(id) === String(ownerId)
      )
    );

  const deletedForEveryone =
    message.deletedForEveryone === true ||

    message.deleted_for_everyone === 1;

  const deletedAt =
    message.deletedAt ??
    message.deleted_at ??
    null;

  return {
    localKey: `${String(ownerId)}:${stableId}`,

    ownerId: String(ownerId),

    messageId,

    clientMessageId:
      clientMessageId || messageId,

    senderId,

    receiverId,

    text: deletedForEveryone
      ? ""
      : text,

    replyTo: deletedForEveryone
      ? null
      : message.replyTo ?? null,

    deletedForMe,

    deletedForEveryone,

    deletedAt,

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
  const result = writeTail.then(
    () => database.run(...args)
  );

  writeTail = result.catch(() => {});

  return result;
};

const saveMessage = async (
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

  await runWrite(
    database,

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
      conversation_key,
      deleted_for_me,
      deleted_for_everyone,
      deleted_at
    )

    VALUES (
      ?, ?, ?, ?, ?, ?, ?, ?,
      ?, ?, ?, ?, ?, ?, ?, ?
    )

    ON CONFLICT(local_key)

    DO UPDATE SET

      message_id = COALESCE(
        excluded.message_id,
        messages.message_id
      ),

      client_message_id =
        excluded.client_message_id,

      deleted_for_me = MAX(
        messages.deleted_for_me,
        excluded.deleted_for_me
      ),

      deleted_for_everyone = MAX(
        messages.deleted_for_everyone,
        excluded.deleted_for_everyone
      ),

      deleted_at = COALESCE(
        messages.deleted_at,
        excluded.deleted_at
      ),

      text = CASE

        WHEN messages.deleted_for_everyone = 1
          OR excluded.deleted_for_everyone = 1

        THEN ''

        ELSE excluded.text

      END,

      reply_to = CASE

        WHEN messages.deleted_for_everyone = 1
          OR excluded.deleted_for_everyone = 1

        THEN NULL

        ELSE COALESCE(
          excluded.reply_to,
          messages.reply_to
        )

      END,

      status = CASE

        WHEN messages.status = 'cancelled'
          THEN 'cancelled'

        WHEN (
          messages.deleted_for_everyone = 1
          OR excluded.deleted_for_everyone = 1
        )
        AND messages.status IN ('pending', 'failed')

          THEN 'cancelled'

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

      created_at = CASE

        WHEN excluded.message_id IS NOT NULL

        THEN excluded.created_at

        ELSE messages.created_at

      END,

      delivered_at = COALESCE(
        excluded.delivered_at,
        messages.delivered_at
      ),

      read_at = COALESCE(
        excluded.read_at,
        messages.read_at
      ),

      conversation_key =
        excluded.conversation_key,

      receiver_id =
        excluded.receiver_id,

      sender_id =
        excluded.sender_id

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

      normalized.deletedForEveryone &&
      ["pending", "failed"].includes(
        normalized.status
      )
        ? "cancelled"
        : normalized.status,

      normalized.createdAt,
      normalized.deliveredAt,
      normalized.readAt,
      normalized.conversationKey,
      normalized.deletedForMe ? 1 : 0,

      normalized.deletedForEveryone ? 1 : 0,

      normalized.deletedAt,
    ]
  );

  return findByClientMessageId(
    ownerId,
    normalized.clientMessageId
  );
};

const saveMessages = async (
  ownerId,
  messages
) => {
  const results = [];

  for (const message of messages || []) {
    results.push(
      await saveMessage(
        ownerId,
        message
      )
    );
  }

  return results;
};

const getMessagePage = async (
  ownerId,
  otherUserId,
  {
    before = null,
    limit = 50,
  } = {}
) => {
  const database =
    await initializeDatabase();

  const args = [
    String(ownerId),

    createConversationKey(
      ownerId,
      otherUserId
    ),
  ];

  const boundary = before
    ? `
      AND (
        created_at < ?
        OR (
          created_at = ?
          AND local_key < ?
        )
      )
    `
    : "";

  if (before) {
    args.push(
      before.createdAt,
      before.createdAt,
      before.localKey
    );
  }

  args.push(
    Math.max(
      1,
      Math.min(
        200,
        Number(limit) || 50
      )
    ) + 1
  );

  const result = await database.query(
    `
    SELECT *

    FROM messages

    WHERE owner_id = ?

      AND conversation_key = ?

      AND deleted_for_me = 0

      ${boundary}

    ORDER BY
      created_at DESC,
      local_key DESC

    LIMIT ?
    `,
    args
  );

  const rows = result.values || [];

  const size = args.at(-1) - 1;

  const messages = rows
    .slice(0, size)
    .map(mapRow)
    .reverse();

  return {
    messages,

    hasMore: rows.length > size,

    before: messages[0]
      ? {
          createdAt: messages[0].createdAt,

          localKey: messages[0].localKey,
        }
      : before,
  };
};

const getMessages = async (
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

  const result = await database.query(
    `
    SELECT *

    FROM messages

    WHERE owner_id = ?

      AND conversation_key = ?

      AND deleted_for_me = 0

    ORDER BY created_at ASC
    `,
    [
      String(ownerId),
      conversationKey,
    ]
  );

  return (
    result.values || []
  ).map(mapRow);
};

const getPendingMessages = async (
  ownerId
) => {
  const database =
    await initializeDatabase();

  const result = await database.query(
    `
    SELECT *

    FROM messages

    WHERE owner_id = ?

      AND sender_id = ?

      AND status IN ('pending', 'failed')

      AND deleted_for_everyone = 0

    ORDER BY created_at ASC
    `,
    [
      String(ownerId),
      String(ownerId),
    ]
  );

  return (
    result.values || []
  ).map(mapRow);
};

const findByClientMessageId = async (
  ownerId,
  clientMessageId
) => {
  const database =
    await initializeDatabase();

  const result = await database.query(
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

const findByMessageId = async (
  ownerId,
  messageId
) => {
  const database =
    await initializeDatabase();

  const result = await database.query(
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

const updateMessage = async (
  ownerId,
  message
) => {
  return saveMessage(
    ownerId,
    message
  );
};

const getLastSync = async (
  ownerId,
  otherUserId
) => {
  const database =
    await initializeDatabase();

  const syncKey =
    `sync:${ownerId}:${otherUserId}`;

  const result = await database.query(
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
    result.values[0].sync_value || null
  );
};

const setLastSync = async (
  ownerId,
  otherUserId,
  value
) => {
  const database =
    await initializeDatabase();

  const syncKey =
    `sync:${ownerId}:${otherUserId}`;

  await runWrite(
    database,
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

const clearUser = async (
  ownerId
) => {
  const database =
    await initializeDatabase();

  await runWrite(
    database,
    `
    DELETE FROM messages

    WHERE owner_id = ?
    `,
    [
      String(ownerId),
    ]
  );

  await runWrite(
    database,
    `
    DELETE FROM sync_metadata

    WHERE sync_key LIKE ?
    `,
    [
      `sync:${ownerId}:%`,
    ]
  );

  await runWrite(
    database,
    `
    DELETE FROM connected_users

    WHERE owner_id = ?
    `,
    [
      String(ownerId),
    ]
  );


  await runWrite(
    database,

    `
    DELETE FROM message_deletion_outbox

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

  } catch {
    console.warn(
      "[SQLite] Invalid reply metadata"
    );

    return null;
  }
};

const mapRow = (row) => ({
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

  deletedForMe:
    Number(row.deleted_for_me) === 1,

  deletedForEveryone:
    Number(row.deleted_for_everyone) === 1,

  deletedAt:
    row.deleted_at || null,

  text:
    Number(row.deleted_for_everyone) === 1
      ? ""
      : row.text,

  replyTo:
    Number(row.deleted_for_everyone) === 1
      ? null
      : parseReplyTo(row.reply_to),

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

  if (
    existingStatus === "cancelled" ||
    incomingStatus === "cancelled"
  ) {
    return "cancelled";
  }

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
    [
      String(ownerId),
    ]
  );

  return (
    result.values || []
  ).map(
    (row) => ({
      connectionId:
        row.connection_id,

      cachedAt:
        row.cached_at,

      user: {
        _id:
          row.user_id,

        name:
          row.name,

        profileImage:
          row.profile_image || "",

        localProfileImage:
          row.local_profile_image || "",

        role:
          row.role || "",

        bio:
          row.bio || "",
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
    existingContacts.map(
      (connection) => [
        String(connection.user._id),

        connection.user,
      ]
    )
  );

  const cachedAt =
    new Date().toISOString();

  const statements = [
    {
      statement: `
        DELETE FROM connected_users

        WHERE owner_id = ?
      `,

      values: [
        owner,
      ],
    },
  ];

  for (const connection of connections) {
    const user = connection?.user;

    const userId = String(
      user?._id ||
      user?.id ||
      ""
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


const deleteLocalMessages = async (
  ownerId,
  otherUserId,
  clientMessageIds,
  mode
) => {
  const owner = String(ownerId || "");

  const other = String(otherUserId || "");

  if (
    !/^[a-fA-F0-9]{24}$/.test(owner) ||

    !/^[a-fA-F0-9]{24}$/.test(other) ||

    owner === other
  ) {
    throw new Error(
      "Invalid conversation"
    );
  }

  if (
    mode !== "me" &&
    mode !== "everyone"
  ) {
    throw new Error(
      "Invalid deletion mode"
    );
  }

  if (
    !Array.isArray(clientMessageIds) ||

    clientMessageIds.length === 0 ||

    clientMessageIds.length > 100 ||

    clientMessageIds.some(
      (id) =>
        typeof id !== "string" ||
        !id.trim() ||
        id.length > 128
    )
  ) {
    throw new Error(
      "Invalid message selection"
    );
  }

  const ids = [
    ...new Set(clientMessageIds)
  ];

  const database =
    await initializeDatabase();

  const operation = writeTail.then(
    async () => {
      const conversationKey =
        createConversationKey(
          owner,
          other
        );

      const placeholders =
        ids.map(() => "?").join(",");

      const result =
        await database.query(
          `
          SELECT *

          FROM messages

          WHERE owner_id = ?

            AND conversation_key = ?

            AND client_message_id
              IN (${placeholders})
          `,

          [
            owner,
            conversationKey,
            ...ids,
          ]
        );

      const messages =
        result.values || [];

      if (
        messages.length !== ids.length
      ) {
        throw new Error(
          "Selected messages unavailable"
        );
      }


      if (
        mode === "everyone" &&

        messages.some(
          (message) =>
            message.sender_id !== owner
        )
      ) {
        throw new Error(
          "Cannot delete received messages for everyone"
        );
      }

      const requestedAt =
        new Date().toISOString();

      const statements = [];

      for (const message of messages) {
        if (mode === "me") {
          statements.push({
            statement: `
              UPDATE messages

              SET deleted_for_me = 1

              WHERE owner_id = ?

                AND client_message_id = ?
            `,

            values: [
              owner,
              message.client_message_id,
            ],
          });

        } else {
          statements.push({
            statement: `
              UPDATE messages

              SET
                deleted_for_everyone = 1,

                deleted_at = COALESCE(
                  deleted_at,
                  ?
                ),

                text = '',

                reply_to = NULL,

                status = CASE

                  WHEN status IN (
                    'pending',
                    'failed'
                  )

                  THEN 'cancelled'

                  ELSE status

                END

              WHERE owner_id = ?

                AND client_message_id = ?

                AND sender_id = ?
            `,

            values: [
              requestedAt,
              owner,
              message.client_message_id,
              owner,
            ],
          });
        }

        statements.push({
          statement: `
            INSERT INTO message_deletion_outbox (
              owner_id,
              client_message_id,
              other_user_id,
              sender_id,
              mode,
              requested_at
            )

            VALUES (?, ?, ?, ?, ?, ?)

            ON CONFLICT(
              owner_id,
              client_message_id,
              mode
            )

            DO NOTHING
          `,

          values: [
            owner,
            message.client_message_id,
            other,
            message.sender_id,
            mode,
            requestedAt,
          ],
        });
      }

      await database.executeSet(
        statements,
        true
      );

      console.info(
        `[ChatSQLite] Local deletion committed. Mode: ${mode}. Count: ${messages.length}`
      );

      return {
        success: true,

        mode,

        deletedCount: messages.length,

        clientMessageIds: ids,
      };
    }
  );

  writeTail = operation.catch(
    () => {}
  );

  return operation;
};

const getPendingDeletions = async (
  ownerId
) => {
  const owner = String(ownerId || "");

  if (
    !/^[a-fA-F0-9]{24}$/.test(owner)
  ) {
    throw new Error(
      "Invalid deletion owner"
    );
  }

  const database =
    await initializeDatabase();

  const result =
    await database.query(
      `
      SELECT *

      FROM message_deletion_outbox

      WHERE owner_id = ?

      ORDER BY requested_at ASC,
        client_message_id ASC
      `,

      [owner]
    );

  return (result.values || []).map(
    (row) => ({
      ownerId:
        row.owner_id,

      clientMessageId:
        row.client_message_id,

      otherUserId:
        row.other_user_id,

      senderId:
        row.sender_id,

      mode:
        row.mode,

      requestedAt:
        row.requested_at,
    })
  );
};

const acknowledgeDeletion = async (
  ownerId,
  deletion
) => {
  const owner = String(ownerId || "");

  if (
    !/^[a-fA-F0-9]{24}$/.test(owner) ||

    deletion?.ownerId !== owner ||

    !deletion.clientMessageId ||

    !deletion.requestedAt ||

    !["me", "everyone"].includes(
      deletion.mode
    )
  ) {
    throw new Error(
      "Invalid deletion acknowledgement"
    );
  }

  const database =
    await initializeDatabase();

  const result = await runWrite(
    database,

    `
    DELETE FROM message_deletion_outbox

    WHERE owner_id = ?

      AND client_message_id = ?

      AND mode = ?

      AND requested_at = ?
    `,

    [
      owner,

      deletion.clientMessageId,

      deletion.mode,

      deletion.requestedAt,
    ]
  );

  const acknowledged =
    Number(result?.changes?.changes || 0) > 0;

  if (acknowledged) {
    console.info(
      "[ChatSQLite] Deletion acknowledged"
    );
  }

  return acknowledged;
};

const getPendingDeletionCount = async (
  ownerId
) => {
  const database =
    await initializeDatabase();

  const result =
    await database.query(
      `
      SELECT COUNT(*) AS total

      FROM message_deletion_outbox

      WHERE owner_id = ?
      `,

      [String(ownerId)]
    );

  return Number(
    result.values?.[0]?.total || 0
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
  deleteLocalMessages,
  getPendingDeletions,
  acknowledgeDeletion,
  getPendingDeletionCount,
};
