const Connection = require("../models/Connection");

const PRESENCE_TIMEOUT = 45000;

const SNAPSHOT_RATE_LIMIT = 2000;

const activeSessions = new Map();


const pruneExpiredSessions = () => {
  const now = Date.now();

  for (const [userId, sessions] of activeSessions) {
    for (const [socketId, expiresAt] of sessions) {
      if (expiresAt <= now) {
        sessions.delete(socketId);
      }
    }

    if (sessions.size === 0) {
      activeSessions.delete(userId);
    }
  }
};


const markSessionActive = (
  userId,
  socketId
) => {
  const owner = String(userId);

  if (!activeSessions.has(owner)) {
    activeSessions.set(
      owner,
      new Map()
    );
  }

  activeSessions.get(owner).set(
    socketId,
    Date.now() + PRESENCE_TIMEOUT
  );
};


const markSessionInactive = (
  userId,
  socketId
) => {
  const owner = String(userId);

  const sessions =
    activeSessions.get(owner);

  if (!sessions) return;

  sessions.delete(socketId);

  if (sessions.size === 0) {
    activeSessions.delete(owner);
  }
};


const isUserOnline = (userId) => {
  const sessions =
    activeSessions.get(String(userId));

  if (!sessions) return false;

  const now = Date.now();

  for (const expiresAt of sessions.values()) {
    if (expiresAt > now) {
      return true;
    }
  }

  return false;
};

const getConnectedUserIds = async (
  userId
) => {
  const connections =
    await Connection.find({
      status: "accepted",

      $or: [
        { sender: userId },
        { receiver: userId },
      ],
    })
      .select("sender receiver")
      .lean();

  return [
    ...new Set(
      connections.map((connection) => {
        const senderId =
          String(connection.sender);

        const receiverId =
          String(connection.receiver);

        return senderId === String(userId)
          ? receiverId
          : senderId;
      })
    ),
  ];
};

const respond = (callback, payload) => {
  if (typeof callback === "function") {
    callback(payload);
  }
};


const registerPresenceHandlers = (
  socket
) => {
  const userId = String(socket.user.id);

  let lastSnapshotAt = 0;

  let snapshotInProgress = false;


  socket.on(
    "presence:update",
    (payload, callback) => {
      if (
        !payload ||
        typeof payload.active !== "boolean"
      ) {
        return respond(callback, {
          success: false,
          message: "Invalid presence payload",
        });
      }

      if (payload.active) {
        markSessionActive(
          userId,
          socket.id
        );
      } else {
        markSessionInactive(
          userId,
          socket.id
        );
      }

      respond(callback, {
        success: true,
      });
    }
  );


  socket.on(
    "presence:snapshot",
    async (callback) => {
      if (typeof callback !== "function") {
        return;
      }

      const now = Date.now();

      if (
        snapshotInProgress ||
        now - lastSnapshotAt <
          SNAPSHOT_RATE_LIMIT
      ) {
        return respond(callback, {
          success: false,
          message: "Please retry later",
        });
      }

      lastSnapshotAt = now;

      snapshotInProgress = true;

      try {
        const connectedIds =
          await getConnectedUserIds(userId);

        if (!socket.connected) return;

        pruneExpiredSessions();

        const users = connectedIds.map(
          (connectedId) => ({
            userId: connectedId,

            online:
              isUserOnline(connectedId),
          })
        );

        respond(callback, {
          success: true,
          users,
          generatedAt: Date.now(),
        });

      } catch (error) {
        console.error(
          "[Presence] Snapshot failed:",
          error.message
        );

        respond(callback, {
          success: false,
          message:
            "Unable to retrieve presence",
        });

      } finally {
        snapshotInProgress = false;
      }
    }
  );

  socket.on("disconnect", () => {
    markSessionInactive(
      userId,
      socket.id
    );
  });
};


const cleanupTimer = setInterval(
  pruneExpiredSessions,
  15000
);

cleanupTimer.unref?.();

module.exports = {
  registerPresenceHandlers,
  isUserOnline,
};
