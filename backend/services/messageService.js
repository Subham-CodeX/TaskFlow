const crypto = require("crypto");
const mongoose = require("mongoose");

const Message = require("../models/Message");
const Counter = require("../models/ChatSyncCounter");

const {
  notifyNewMessage,
} = require("./pushNotificationService");

const conversationKey = (a, b) =>
  [String(a), String(b)].sort().join(":");

const transaction = async (work) => {
  const session = await mongoose.startSession();

  try {
    return await session.withTransaction(
      () => work(session)
    );
  } finally {
    await session.endSession();
  }
};

const nextSequence = async (a, b, session) => {
  const counter = await Counter.findOneAndUpdate(
    {
      _id: conversationKey(a, b),
    },
    {
      $inc: { value: 1 },
    },
    {
      upsert: true,
      returnDocument: "after",
      session,
      setDefaultsOnInsert: false,
    }
  );

  return counter.value;
};

const User = require("../models/User");

const generateMessageId = () => {
  return crypto.randomUUID();
};

const isValidObjectId = (id) => {
  return mongoose.Types.ObjectId.isValid(id);
};


const formatMessage = (message) => {
  if (!message) {
    return null;
  }
  
  const deletedForEveryone =
    message.deletedForEveryone === true;

  const deletedFor = (
    message.deletedFor || []
  ).map((userId) => String(userId));

  const visibleText = deletedForEveryone
    ? ""
    : message.text;

  return {
    id: message._id?.toString(),

    syncSequence: message.syncSequence || null,

    updatedAt:
      message.updatedAt || message.createdAt,

    messageId: message.messageId,

    message_id: message.messageId,

    clientMessageId:
      message.clientMessageId,

    client_message_id:
      message.clientMessageId,

    senderId:
      message.senderId?.toString(),

    sender_id:
      message.senderId?.toString(),

    receiverId:
      message.receiverId?.toString(),

    receiver_id:
      message.receiverId?.toString(),

    text: visibleText,

    message: visibleText,

    deletedFor,

    deletedForEveryone,

    deletedAt:
      message.deletedAt || null,

    replyTo: !deletedForEveryone && message.replyTo
      ? {
          messageId:
            message.replyTo.messageId,

          clientMessageId:
            message.replyTo.clientMessageId || null,

          senderId:
            String(message.replyTo.senderId),

          senderName:
            message.replyTo.senderName || "User",

          text:
            message.replyTo.text,
        }
      : null,

    status: message.status,

    createdAt:
      message.createdAt,

    created_at:
      message.createdAt,

    deliveredAt:
      message.deliveredAt || null,

    delivered_at:
      message.deliveredAt || null,

    readAt:
      message.readAt || null,

    read_at:
      message.readAt || null,
  };
};


const ensureUserExists = async (userId) => {
  if (!isValidObjectId(userId)) {
    return null;
  }

  return User.findById(userId)
    .select("_id")
    .lean();
};


const resolveReplyReference = async ({
  replyTo,
  senderId,
  receiverId,
}) => {
  if (replyTo == null) {
    return null;
  }

  if (
    typeof replyTo !== "object" ||
    Array.isArray(replyTo)
  ) {
    throw new Error("Invalid reply reference");
  }

  const messageId =
    typeof replyTo.messageId === "string"
      ? replyTo.messageId.trim()
      : "";

  const clientMessageId =
    typeof replyTo.clientMessageId === "string"
      ? replyTo.clientMessageId.trim()
      : "";

  if (!messageId && !clientMessageId) {
    throw new Error(
      "Original message ID is required"
    );
  }

  // Prefer the server-generated ID.

  const identifier = messageId
    ? { messageId }
    : { clientMessageId };

  // The original message must belong
  // to this exact conversation.

  const originalMessage =
    await Message.findOne({
      ...identifier,

      $or: [
        {
          senderId,
          receiverId,
        },
        {
          senderId: receiverId,
          receiverId: senderId,
        },
      ],
    }).lean();

  if (!originalMessage) {
    throw new Error(
      "Original reply message is unavailable"
    );
  }

  if (originalMessage.deletedForEveryone === true) {
    throw new Error(
      "Cannot reply to a deleted message"
    );
  }

  if (
    clientMessageId &&
    originalMessage.clientMessageId !==
      clientMessageId
  ) {
    throw new Error(
      "Reply message identifiers do not match"
    );
  }

  const originalSender =
    await User.findById(
      originalMessage.senderId
    )
      .select("name")
      .lean();

  // Never trust quoted text or sender
  // information supplied by the client.

  return {
    messageId:
      originalMessage.messageId,

    clientMessageId:
      originalMessage.clientMessageId,

    senderId:
      originalMessage.senderId,

    senderName:
      originalSender?.name || "User",

    text:
      originalMessage.text,
  };
};


const saveMessage = async ({
  senderId,
  receiverId,
  message,
  text,
  clientMessageId,
  replyTo = null,
}) => {
  if (!isValidObjectId(senderId)) {
    throw new Error(
      "Invalid sender ID"
    );
  }

  if (!isValidObjectId(receiverId)) {
    throw new Error(
      "Invalid receiver ID"
    );
  }

  if (
    senderId.toString() ===
    receiverId.toString()
  ) {
    throw new Error(
      "You cannot send a message to yourself"
    );
  }

  const sender =
    await ensureUserExists(senderId);

  if (!sender) {
    throw new Error(
      "Sender account not found"
    );
  }

  const receiver =
    await ensureUserExists(receiverId);

  if (!receiver) {
    throw new Error(
      "Receiver account not found"
    );
  }

  const messageText = String(
    text !== undefined
      ? text
      : message !== undefined
      ? message
      : ""
  ).trim();

  if (!messageText) {
    throw new Error(
      "Message cannot be empty"
    );
  }

  if (messageText.length > 10000) {
    throw new Error(
      "Message is too long"
    );
  }

  const finalClientMessageId =
    clientMessageId &&
    String(clientMessageId).trim()
      ? String(clientMessageId).trim()
      : crypto.randomUUID();


  const existingMessage =
    await Message.findOne({
      clientMessageId: finalClientMessageId,
    });

  if (existingMessage) {
    const sameSender =
      String(existingMessage.senderId) ===
      String(senderId);

    const sameReceiver =
      String(existingMessage.receiverId) ===
      String(receiverId);

    if (!sameSender || !sameReceiver) {
      throw new Error(
        "Message ID conflict: ownership mismatch"
      );
    }

    return formatMessage(existingMessage);
  }


  const resolvedReply =
    await resolveReplyReference({
      replyTo,
      senderId,
      receiverId,
    });

  const messageDocument =
    new Message({
      messageId:
        generateMessageId(),

      clientMessageId:
        finalClientMessageId,

      senderId,

      receiverId,

      text: messageText,

      replyTo: resolvedReply,

      status: "sent",
    });

  try {
    await transaction(async (session) => {
      messageDocument.syncSequence =
        await nextSequence(
          senderId,
          receiverId,
          session
        );

      // Construct a fresh document
      // on each transaction retry.

      await new Message(
        messageDocument.toObject()
      ).save({ session });
    });
  } catch (error) {
    if (error?.code === 11000) {
      const duplicate =
        await Message.findOne({
          clientMessageId: finalClientMessageId,
        });

      if (!duplicate) {
        throw error;
      }

      const sameSender =
        String(duplicate.senderId) ===
        String(senderId);

      const sameReceiver =
        String(duplicate.receiverId) ===
        String(receiverId);

      if (!sameSender || !sameReceiver) {
        throw new Error(
          "Message ID conflict: ownership mismatch"
        );
      }

      return formatMessage(duplicate);
    }

    throw error;
  }

  const formattedMessage = formatMessage(
    messageDocument
  );

  // Send FCM notification after successful persistence.
  // Notification failure must not interrupt chat delivery.
  void Promise.resolve()
    .then(() => notifyNewMessage(formattedMessage))
    .catch((error) => {
      console.error(
        "[FCM] Message notification failed:",
        error
      );
    });

  return formatMessage(
    messageDocument
  );
};


const getChatHistory = async ({
  userId,
  otherUserId,
  limit = 100,
  before = null,
  beforeId = null,
}) => {
  if (!isValidObjectId(userId)) {
    throw new Error(
      "Invalid user ID"
    );
  }

  if (!isValidObjectId(otherUserId)) {
    throw new Error(
      "Invalid other user ID"
    );
  }

  let safeLimit = Number(limit);

  if (
    !Number.isInteger(safeLimit) ||
    safeLimit <= 0
  ) {
    safeLimit = 100;
  }

  safeLimit = Math.min(
    safeLimit,
    100
  );

  const query = {
    $or: [
      {
        senderId: userId,
        receiverId: otherUserId,
      },
      {
        senderId: otherUserId,
        receiverId: userId,
      },
    ],
  };

  if (before) {
    const date = new Date(before);

    if (Number.isNaN(date.getTime())) {
      throw new Error(
        "Invalid history date"
      );
    }

    if (beforeId) {
      if (
        typeof beforeId !== "string" ||
        beforeId.length > 128
      ) {
        throw new Error(
          "Invalid history ID"
        );
      }

      query.$and = [
        {
          $or: [
            {
              createdAt: {
                $lt: date,
              },
            },
            {
              createdAt: date,

              messageId: {
                $lt: beforeId,
              },
            },
          ],
        },
      ];
    } else {
      query.createdAt = {
        $lt: date,
      };
    }
  }

  const messages =
    await Message.find(query)
      .sort({
        createdAt: -1,
        messageId: -1,
      })
      .limit(safeLimit)
      .lean();

  messages.reverse();

  return messages.map(
    formatMessage
  );
};



const getMessagesAfter = async ({
  userId,
  otherUserId,
  afterCreatedAt,
  afterId,
  limit = 200,
  changes = false,
}) => {
  if (
    !isValidObjectId(userId) ||
    !isValidObjectId(otherUserId)
  ) {
    throw new Error(
      "Invalid user ID"
    );
  }

  let safeLimit = Number(limit);

  if (
    !Number.isInteger(safeLimit) ||
    safeLimit <= 0
  ) {
    safeLimit = 200;
  }

  safeLimit = Math.min(
    safeLimit,
    500
  );

  const conversationFilter = {
    $or: [
      {
        senderId: userId,
        receiverId: otherUserId,
      },
      {
        senderId: otherUserId,
        receiverId: userId,
      },
    ],
  };

  const filters = [
    conversationFilter,
  ];

  const timeField = changes
    ? "updatedAt"
    : "createdAt";

  // Compound cursor:
  // createdAt + MongoDB _id.

  if (afterCreatedAt || afterId) {
    if (
      !afterCreatedAt ||
      !afterId ||
      !mongoose.Types.ObjectId.isValid(afterId)
    ) {
      throw new Error(
        "Invalid synchronization cursor"
      );
    }

    const afterDate =
      new Date(afterCreatedAt);

    if (
      Number.isNaN(afterDate.getTime())
    ) {
      throw new Error(
        "Invalid synchronization date"
      );
    }

    filters.push({
      $or: [
        {
          [timeField]: {
            $gt: afterDate,
          },
        },
        {
          [timeField]: afterDate,

          _id: {
            $gt:
              new mongoose.Types.ObjectId(
                afterId
              ),
          },
        },
      ],
    });
  }

  const messages =
    await Message.find({
      $and: filters,
    })
      .sort({
        [timeField]: 1,
        _id: 1,
      })
      .limit(safeLimit)
      .lean();

  return messages.map(
    formatMessage
  );
};


const getOfflineMessages =
  async (userId) => {
    if (!isValidObjectId(userId)) {
      throw new Error(
        "Invalid user ID"
      );
    }

    const messages =
      await Message.find({
        receiverId: userId,

        status: {
          $in: ["sent"],
        },
      })
        .sort({
          createdAt: 1,
        })
        .limit(500)
        .lean();

    return messages.map(
      formatMessage
    );
  };


const updateReceipt = async (
  messageId,
  receiverId,
  status
) => {
  if (
    !messageId ||
    !isValidObjectId(receiverId)
  ) {
    return null;
  }

  return transaction(async (session) => {
    const doc = await Message.findOne({
      messageId: String(messageId),
      receiverId,
    }).session(session);

    if (!doc) {
      return null;
    }

    if (
      doc.status === "read" ||
      (
        status === "delivered" &&
        doc.status === "delivered"
      )
    ) {
      return formatMessage(doc);
    }

    const now = new Date();

    doc.status = status;

    if (!doc.deliveredAt) {
      doc.deliveredAt = now;
    }

    if (status === "read") {
      doc.readAt = now;
    }

    doc.syncSequence =
      await nextSequence(
        doc.senderId,
        doc.receiverId,
        session
      );

    await doc.save({ session });

    return formatMessage(doc);
  });
};


const markDelivered = (
  messageId,
  receiverId
) =>
  updateReceipt(
    messageId,
    receiverId,
    "delivered"
  );


const markMessageRead = ({
  messageId,
  userId,
}) =>
  updateReceipt(
    messageId,
    userId,
    "read"
  );


const markMessagesDelivered = async (
  ids,
  receiverId
) => {
  if (
    !Array.isArray(ids) ||
    !isValidObjectId(receiverId)
  ) {
    return [];
  }

  const results = [];

  for (const id of new Set(ids)) {
    if (
      typeof id !== "string" ||
      !id.trim()
    ) {
      continue;
    }

    const result =
      await markDelivered(
        id,
        receiverId
      );

    if (result) {
      results.push(result);
    }
  }

  return results;
};


const markConversationRead = async ({
  userId,
  otherUserId,
}) => {
  if (
    !isValidObjectId(userId) ||
    !isValidObjectId(otherUserId)
  ) {
    throw new Error(
      "Invalid user ID"
    );
  }

  const cursor = Message.find({
    senderId: otherUserId,

    receiverId: userId,

    status: {
      $in: [
        "sent",
        "delivered",
      ],
    },
  })
    .select("messageId")
    .lean()
    .cursor();

  for await (const doc of cursor) {
    await markMessageRead({
      messageId: doc.messageId,
      userId,
    });
  }

  return true;
};


const getSequenceChanges = async ({
  userId,
  otherUserId,
  after,
  limit,
}) => {
  if (
    !isValidObjectId(userId) ||
    !isValidObjectId(otherUserId) ||
    !Number.isSafeInteger(after) ||
    after < 0
  ) {
    throw new Error(
      "Invalid sequence cursor"
    );
  }

  const size = Math.min(
    500,
    Math.max(
      1,
      Number.isSafeInteger(Number(limit))
        ? Number(limit)
        : 200
    )
  );

  const docs = await Message.find({
    $or: [
      {
        senderId: userId,
        receiverId: otherUserId,
      },
      {
        senderId: otherUserId,
        receiverId: userId,
      },
    ],

    syncSequence: {
      $gt: after,
    },
  })
    .sort({
      syncSequence: 1,
    })
    .limit(size)
    .read("primary")
    .lean();

  return {
    messages:
      docs.map(formatMessage),

    nextCursor:
      docs.at(-1)?.syncSequence ?? after,

    hasMore:
      docs.length === size,
  };
};

const deleteMessages = async ({
  userId,
  otherUserId,
  clientMessageIds,
  mode,
}) => {

  if (
    !isValidObjectId(userId) ||
    !isValidObjectId(otherUserId) ||
    String(userId) === String(otherUserId)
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
    clientMessageIds.length > 100
  ) {
    throw new Error(
      "Invalid message selection"
    );
  }

  if (
    clientMessageIds.some(
      (id) =>
        typeof id !== "string" ||
        !id.trim() ||
        id.length > 128
    )
  ) {
    throw new Error(
      "Invalid message identifier"
    );
  }

  const ids = [
    ...new Set(
      clientMessageIds.map(
        (id) => id.trim()
      )
    ),
  ];

  return transaction(async (session) => {
    const messages = await Message.find({
      clientMessageId: {
        $in: ids,
      },

      $or: [
        {
          senderId: userId,
          receiverId: otherUserId,
        },
        {
          senderId: otherUserId,
          receiverId: userId,
        },
      ],
    }).session(session);

    if (messages.length !== ids.length) {
      throw new Error(
        "Selected messages are unavailable"
      );
    }

    if (mode === "everyone") {
      const containsReceivedMessage =
        messages.some(
          (message) =>
            String(message.senderId) !==
            String(userId)
        );

      if (containsReceivedMessage) {
        throw new Error(
          "You can only delete your own messages for everyone"
        );
      }
    }

    const results = [];

    for (const message of messages) {
      let changed = false;

      if (mode === "me") {
        const alreadyDeleted = (
          message.deletedFor || []
        ).some(
          (id) =>
            String(id) === String(userId)
        );

        if (!alreadyDeleted) {
          message.deletedFor =
            message.deletedFor || [];

          message.deletedFor.push(userId);

          changed = true;
        }

      } else {
        if (
          message.deletedForEveryone !== true
        ) {
          message.deletedForEveryone = true;

          message.deletedAt = new Date();

          changed = true;
        }
      }

      if (changed) {
        message.syncSequence =
          await nextSequence(
            message.senderId,
            message.receiverId,
            session
          );

        await message.save({
          session,
        });
      }

      results.push(
        formatMessage(message)
      );
    }

    return results;
  });
};


module.exports = {
  saveMessage,
  getChatHistory,
  getMessagesAfter,
  getSequenceChanges,
  getOfflineMessages,
  markDelivered,
  markMessagesDelivered,
  markMessageRead,
  markConversationRead,
  formatMessage,
  deleteMessages,
};
