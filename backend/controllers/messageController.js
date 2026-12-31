const mongoose = require("mongoose");

const {
  getChatHistory,
  getMessagesAfter,
  getSequenceChanges,
  saveMessage,
  deleteMessages,
} = require("../services/messageService");

const Connection =
  require("../models/Connection");


const isValidObjectId = (id) => {
  return mongoose.Types.ObjectId.isValid(id);
};

const findConnection = async (
  userA,
  userB
) => {
  return Connection.findOne({
    $or: [
      {
        sender: userA,
        receiver: userB,
      },
      {
        sender: userB,
        receiver: userA,
      },
    ],
  });
};

const requireAcceptedConnection =
  async (
    userId,
    otherUserId
  ) => {
    const connection =
      await findConnection(
        userId,
        otherUserId
      );

    if (!connection) {
      throw new Error(
        "You are not connected with this user"
      );
    }

    if (
      connection.status !==
      "accepted"
    ) {
      throw new Error(
        "Chat is only available for accepted connections"
      );
    }

    return connection;
  };


exports.getMessages = async (
  req,
  res
) => {
  try {
    const userId =
      req.user.id;

    const otherUserId =
      req.params.userId;

    if (
      !isValidObjectId(
        otherUserId
      )
    ) {
      return res.status(400).json({
        success: false,
        message:
          "Invalid user ID",
      });
    }

    if (
      userId.toString() ===
      otherUserId.toString()
    ) {
      return res.status(400).json({
        success: false,
        message:
          "You cannot open a chat with yourself",
      });
    }

    await requireAcceptedConnection(
      userId,
      otherUserId
    );

    
  if (req.query.afterSequence !== undefined) {
    const result = await getSequenceChanges({userId,otherUserId,after:Number(req.query.afterSequence),limit:req.query.limit || 200});
    return res.json({success:true,sequenceSync:true,...result});
  }
  const hasCompoundCursor =
    req.query.afterCreatedAt ||
    req.query.afterId;

  if (hasCompoundCursor) {
    const messages = await getMessagesAfter({
      userId,
      otherUserId,

      afterCreatedAt:
        req.query.afterCreatedAt,

      afterId:
        req.query.afterId,

      limit:
        req.query.limit || 200,
      changes: req.query.changes === "1",
    });

    const safeLimit = Math.min(
      Math.max(
        Number(req.query.limit) || 200,
        1
      ),
      500
    );

    return res.status(200).json({
      success: true,
      messages,
      sync: true,
      hasMore: messages.length === safeLimit,
    });
  }


    const limit =
      req.query.limit ||
      100;

    const before =
      req.query.before ||
      null;

    const messages =
      await getChatHistory({
        userId,
        otherUserId,

        limit,

        before,
        beforeId: req.query.beforeId || null,
      });


    return res.status(200).json({
      success: true,

      messages,

      pagination: {
        limit:
          Number(limit) ||
          100,

        before,

        hasMore:
          messages.length ===
          Math.min(
            Number(limit) ||
              100,
            100
          ),
      },
    });

  } catch (error) {
    console.error("Get Messages Error:", error);

    return res.status(
      error.message.includes("Invalid")
        ? 400
        : error.message.includes("not connected") ||
          error.message.includes("accepted connections")
        ? 403
        : 500
    ).json({
      success: false,
      message:
        error.message || "Failed to load messages",
    });
  }
};


exports.createMessage = async (
  req,
  res
) => {
  try {
    const senderId =
      req.user.id;

    const receiverId =
      req.params.userId;

    const {
      text,
      message,
      clientMessageId,
      replyTo = null,
    } = req.body;

    if (
      !isValidObjectId(
        receiverId
      )
    ) {
      return res.status(400).json({
        success: false,
        message:
          "Invalid receiver ID",
      });
    }

    if (
      senderId.toString() ===
      receiverId.toString()
    ) {
      return res.status(400).json({
        success: false,
        message:
          "You cannot send a message to yourself",
      });
    }

    await requireAcceptedConnection(
      senderId,
      receiverId
    );

    const savedMessage =
      await saveMessage({
        senderId,

        receiverId,

        text:
          text !== undefined
            ? text
            : message,

        clientMessageId,
        replyTo,
      });

    const io = req.app.get("chatIo");
    if (io) {
      io.to(`user:${senderId}`).emit("message_sent", savedMessage);
      io.to(`user:${receiverId}`).emit("receive_message", savedMessage);
    }

    return res.status(201).json({
      success: true,

      message:
        savedMessage,
    });

  } catch (error) {
    console.error(
      "Create Message Error:",
      error
    );

    return res.status(400).json({
      success: false,
      message:
        error.message ||
        "Failed to send message",
    });
  }
};

exports.deleteSelectedMessages = async (
  req,
  res
) => {
  try {
    const userId = String(req.user.id);

    const otherUserId =
      req.params.userId;

    const {
      clientMessageIds,
      mode,
    } = req.body || {};

    if (
      !isValidObjectId(otherUserId) ||
      userId === String(otherUserId)
    ) {
      return res.status(400).json({
        success: false,
        message: "Invalid conversation",
      });
    }

    const messages =
      await deleteMessages({
        userId,
        otherUserId,
        clientMessageIds,
        mode,
      });

    const io = req.app.get("chatIo");

    if (io) {
      const event = {
        mode,

        deletedBy: userId,

        messages: messages.map(
          (message) => ({
            messageId:
              message.messageId,

            clientMessageId:
              message.clientMessageId,

            senderId:
              message.senderId,

            receiverId:
              message.receiverId,

            deletedFor:
              message.deletedFor,

            deletedForEveryone:
              message.deletedForEveryone,

            deletedAt:
              message.deletedAt,

            syncSequence:
              message.syncSequence,

            updatedAt:
              message.updatedAt,
          })
        ),
      };


      io.to(`user:${userId}`).emit(
        "messages_deleted",
        event
      );

      if (mode === "everyone") {
        io.to(
          `user:${otherUserId}`
        ).emit(
          "messages_deleted",
          event
        );
      }
    }

    return res.status(200).json({
      success: true,

      mode,

      deletedCount: messages.length,

      messages: messages.map(
        (message) => ({
          messageId: message.messageId,

          clientMessageId:
            message.clientMessageId,

          senderId: message.senderId,
          receiverId: message.receiverId,
          deletedFor: message.deletedFor,
          deletedForEveryone:
            message.deletedForEveryone,

          deletedAt: message.deletedAt,

          syncSequence:
            message.syncSequence,

          updatedAt:
            message.updatedAt,
        })
      ),
    });

  } catch (error) {
    const message = String(
      error?.message ||
      "Message deletion failed"
    );

    let status = 500;

    if (
      message.includes("Invalid")
    ) {
      status = 400;

    } else if (
      message.includes("only delete")
    ) {
      status = 403;

    } else if (
      message.includes("unavailable")
    ) {
      status = 404;
    }

    if (status === 500) {
      console.error(
        "[Chat] Message deletion failed",
        error?.name || "Error"
      );
    }

    return res.status(status).json({
      success: false,

      message:
        status === 500
          ? "Message deletion failed"
          : message,
    });
  }
};
