import ChatStorage from "./chatStorage/chatStorage";

import {
  getSocket,
  subscribeSocket,
} from "./socket";

import {
  syncAllPending,
  syncConversation,
} from "./chatSync";

// import {
//   getConnectedUsers,
// } from "./connectionApi";

import {
  syncConnectedContacts,
} from "./contactSync";

import {
  createRecoveryQueue,
} from "./chatRecovery";

import {
  getAppLifecycle,
  subscribeAppLifecycle,
} from "./appLifecycle";

import {
  getAuthToken,
} from "./sessionStorage";


let activeSession = null;

const subscribers = new Set();

const RECOVERY_INTERVAL = 60000;


export const subscribeChatUpdates = (listener) => {
  subscribers.add(listener);

  return () => {
    subscribers.delete(listener);
  };
};

const publishUpdate = (event) => {
  for (const listener of subscribers) {
    try {
      listener(event);
    } catch (error) {
      console.error(
        "[ChatSync] Subscriber error:",
        error
      );
    }
  }
};


const normalizeMessage = (message) => ({
  ...message,

  messageId:
    message?.messageId ??
    message?.message_id ??
    message?.id ??
    null,

  clientMessageId:
    message?.clientMessageId ??
    message?.client_message_id ??
    null,

  senderId: String(
    message?.senderId ??
    message?.sender_id ??
    ""
  ),

  receiverId: String(
    message?.receiverId ??
    message?.receiver_id ??
    ""
  ),

  text:
    message?.text ??
    message?.message ??
    "",

  status:
    message?.status ?? "sent",

  createdAt:
    message?.createdAt ??
    message?.created_at ??
    new Date().toISOString(),

  deliveredAt:
    message?.deliveredAt ??
    message?.delivered_at ??
    null,

  readAt:
    message?.readAt ??
    message?.read_at ??
    null,
});


export const startChatSync = (ownerId) => {
  if (!ownerId) {
    return () => {};
  }

  ownerId = String(ownerId);

  stopChatSync();

  const session = {
    ownerId,
    stopped: false,
  };

  activeSession = session;

  let boundSocket = null;
  let detachSocket = null;

  const isCurrent = () =>
    !session.stopped &&
    activeSession === session;

  const canSync = () => {
    const lifecycle = getAppLifecycle();

    return (
      isCurrent() &&
      lifecycle.initialized &&
      lifecycle.isActive &&
      lifecycle.isOnline &&
      Boolean(getAuthToken())
    );
  };


  const belongsToOwner = (message) =>
    message.senderId === ownerId ||
    message.receiverId === ownerId;

  const getOtherUserId = (message) =>
    message.senderId === ownerId
      ? message.receiverId
      : message.senderId;


  const persistMessage = async (rawMessage) => {
    if (!isCurrent() || !rawMessage) {
      return null;
    }

    const message =
      normalizeMessage(rawMessage);

    if (
      !belongsToOwner(message) ||
      !message.messageId
    ) {
      return null;
    }

    const saved =
      await ChatStorage.saveMessage(
        ownerId,
        message
      );

    if (isCurrent()) {
      publishUpdate({
        type: "message",
        ownerId,
        otherUserId:
          getOtherUserId(message),
        messages: [saved || message],
      });
    }

    return message;
  };


  const handleReceive = async (
    rawMessage,
    acknowledge
  ) => {
    try {
      const message =
        normalizeMessage(rawMessage);

      if (
        !isCurrent() ||
        message.receiverId !== ownerId ||
        !message.messageId
      ) {
        acknowledge?.({
          success: false,
        });

        return;
      }

      const saved =
        await persistMessage(message);

      acknowledge?.({
        success: Boolean(saved),
        messageId: message.messageId,
      });

    } catch (error) {
      console.error(
        "[ChatSync] Receive failed:",
        error
      );

      acknowledge?.({
        success: false,
      });
    }
  };


  const handleOffline = async (
    rawMessages,
    acknowledge
  ) => {
    try {
      if (
        !isCurrent() ||
        !Array.isArray(rawMessages)
      ) {
        acknowledge?.({
          success: false,
          messageIds: [],
        });

        return;
      }

      const messages = rawMessages
        .map(normalizeMessage)
        .filter(
          (message) =>
            message.receiverId === ownerId &&
            message.messageId
        );

      await ChatStorage.saveMessages(
        ownerId,
        messages
      );

      acknowledge?.({
        success: true,
        messageIds: messages.map(
          (message) => message.messageId
        ),
      });

      if (!isCurrent()) return;

      const conversations = new Map();

      for (const message of messages) {
        const otherUserId =
          getOtherUserId(message);

        if (!conversations.has(otherUserId)) {
          conversations.set(otherUserId, []);
        }

        conversations
          .get(otherUserId)
          .push(message);
      }

      for (const [
        otherUserId,
        conversationMessages,
      ] of conversations) {
        publishUpdate({
          type: "message",
          ownerId,
          otherUserId,
          messages: conversationMessages,
        });
      }

      console.info(
        "[ChatSync] Offline messages saved:",
        messages.length
      );

    } catch (error) {
      console.error(
        "[ChatSync] Offline persistence failed:",
        error
      );

      acknowledge?.({
        success: false,
        messageIds: [],
      });
    }
  };


  const handleReceipt = async (message) => {
    try {
      await persistMessage(message);
    } catch (error) {
      console.error(
        "[ChatSync] Receipt persistence failed:",
        error
      );
    }
  };

  const requestOfflineMessages = () => {
    if (
      !canSync() ||
      !boundSocket?.connected
    ) {
      return;
    }

    boundSocket.timeout(10000).emit(
      "request_offline_messages",
      (error) => {
        if (error && isCurrent()) {
          console.warn(
            "[ChatSync] Offline request timed out"
          );
        }
      }
    );
  };


  const bindSocket = () => {
    if (!isCurrent()) return;

    const socket = getSocket();

    if (socket === boundSocket) {
      return;
    }

    detachSocket?.();

    boundSocket = socket;
    detachSocket = null;

    if (!socket) return;

    socket.on(
      "receive_message",
      handleReceive
    );

    socket.on(
      "offline_messages",
      handleOffline
    );

    socket.on(
      "message_sent",
      handleReceipt
    );

    socket.on(
      "message_delivered",
      handleReceipt
    );

    socket.on(
      "message_read",
      handleReceipt
    );

    detachSocket = () => {
      socket.off(
        "receive_message",
        handleReceive
      );

      socket.off(
        "offline_messages",
        handleOffline
      );

      socket.off(
        "message_sent",
        handleReceipt
      );

      socket.off(
        "message_delivered",
        handleReceipt
      );

      socket.off(
        "message_read",
        handleReceipt
      );
    };

    console.info(
      "[ChatSync] Socket listeners attached"
    );
  };


  const recover = async () => {
    if (!canSync()) return;

    const token = getAuthToken();

    const stillAuthorized = () =>
      canSync() &&
      getAuthToken() === token;

    await ChatStorage.initialize();

    if (!stillAuthorized()) return;

    bindSocket();

    requestOfflineMessages();

    // Recover pending outgoing messages.
    const sentMessages =
      await syncAllPending(ownerId);

    if (!stillAuthorized()) return;

    for (const rawMessage of sentMessages) {
      const message =
        normalizeMessage(rawMessage);

      if (!belongsToOwner(message)) continue;

      publishUpdate({
        type: "message",
        ownerId,
        otherUserId:
          getOtherUserId(message),
        messages: [message],
      });
    }

    // Recover all connected conversations,
    // not only the currently opened one.
    
    let users = [];

    try {
      users = await syncConnectedContacts(
        ownerId
      );

    } catch (error) {
      console.warn(
        "[Contacts] Directory sync failed"
      );
    }

    if (!stillAuthorized()) return;

    for (const connection of users) {
      if (!stillAuthorized()) break;

      const connectedUser =
        connection?.user ?? connection;

      const otherUserId = String(
        connectedUser?._id ??
        connectedUser?.id ??
        ""
      );


      if (
        !otherUserId ||
        otherUserId === ownerId
      ) {
        continue;
      }

      try {
        const messages =
          await syncConversation({
            ownerId,
            otherUserId,
          });

        if (!stillAuthorized()) break;

        publishUpdate({
          type: "conversation-synced",
          ownerId,
          otherUserId,
          messages,
        });

      } catch (error) {
        console.error(
          "[ChatSync] Conversation recovery failed:",
          otherUserId,
          error
        );
      }
    }

    if (stillAuthorized()) {
      console.info(
        "[ChatSync] Recovery completed"
      );
    }
  };

  const recovery = createRecoveryQueue(
    recover,
    (error) => {
      console.error(
        "[ChatSync] Recovery failed:",
        error
      );
    }
  );

  session.requestRecovery = () =>
    recovery.request();


  const unsubscribeSocket =
    subscribeSocket((event) => {
      if (!isCurrent()) return;

      bindSocket();

      if (
        event.type === "connect" ||
        event.type === "reconnect"
      ) {
        recovery.request();
      }
    });

  const unsubscribeLifecycle =
    subscribeAppLifecycle((next, previous) => {
      if (!isCurrent()) return;

      const networkRestored =
        next.isOnline &&
        !previous?.isOnline;

      const appResumed =
        next.isActive &&
        !previous?.isActive;

      const initialized =
        next.initialized &&
        !previous?.initialized;

      if (
        networkRestored ||
        appResumed ||
        initialized
      ) {
        bindSocket();
        recovery.request();
      }
    });


  const timer = window.setInterval(() => {
    if (canSync()) {
      bindSocket();
      recovery.request();
    }
  }, RECOVERY_INTERVAL);


  session.cleanup = () => {
    recovery.stop();

    unsubscribeSocket();
    unsubscribeLifecycle();

    detachSocket?.();

    window.clearInterval(timer);

    boundSocket = null;
    detachSocket = null;
  };

  bindSocket();

  recovery.request();

  console.info("[ChatSync] Manager started");

  return () => {
    if (activeSession === session) {
      stopChatSync();
    }
  };
};


export const requestChatRecovery = () => {
  return activeSession?.requestRecovery?.();
};

export const stopChatSync = () => {
  if (!activeSession) return;

  const session = activeSession;

  session.stopped = true;

  activeSession = null;

  session.cleanup?.();

  console.info("[ChatSync] Manager stopped");
};
