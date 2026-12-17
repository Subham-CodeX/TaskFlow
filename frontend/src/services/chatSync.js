import ChatStorage from "./chatStorage/chatStorage";

import {
  getChatMessages,
  sendMessageApi,
} from "./messageApi";

// ============================================
// GENERATE CLIENT MESSAGE ID
// ============================================

const generateClientMessageId =
  () => {
    if (
      globalThis.crypto &&
      typeof globalThis.crypto
        .randomUUID ===
        "function"
    ) {
      return globalThis.crypto.randomUUID();
    }

    return (
      `${Date.now()}-` +
      `${Math.random()
        .toString(36)
        .slice(2)}`
    );
  };

// ============================================
// CREATE LOCAL MESSAGE
// ============================================

export const createLocalMessage =
  async ({
    ownerId,
    receiverId,
    text,
  }) => {
    const clientMessageId =
      generateClientMessageId();

    const now =
      new Date().toISOString();

    const localMessage = {
      messageId:
        null,

      clientMessageId,

      senderId:
        String(ownerId),

      receiverId:
        String(receiverId),

      text:
        String(text).trim(),

      status:
        "pending",

      createdAt:
        now,

      deliveredAt:
        null,

      readAt:
        null,
    };

    return ChatStorage.saveMessage(
      ownerId,
      localMessage
    );
  };

// ============================================
// SYNC ONE CONVERSATION
// ============================================


const SYNC_BATCH_SIZE = 200;

// ============================================
// PARSE STORED CURSOR
// ============================================

// Replay authoritative history in bounded pages. Never trust an old cache
// cursor to prove that every earlier message exists on this device.
const activeSyncs = new Map();
export const syncConversation = ({ ownerId, otherUserId }) => {
  const key = JSON.stringify([String(ownerId), String(otherUserId)]);
  if (activeSyncs.has(key)) return activeSyncs.get(key);
  const run = (async () => {
    let cursor = { createdAt: new Date(0).toISOString(), id: "000000000000000000000000" };
    const allMessages = [];
    while (true) {
      const messages = await getChatMessages(otherUserId, {
        limit: SYNC_BATCH_SIZE, afterCreatedAt: cursor.createdAt, afterId: cursor.id,
      });
      if (!messages.length) break;
      const latest = messages[messages.length - 1];
      const next = { createdAt: latest.createdAt ?? latest.created_at, id: latest.id };
      if (!next.createdAt || !next.id || JSON.stringify(next) === JSON.stringify(cursor)) {
        throw new Error("History pagination did not advance");
      }
      await ChatStorage.saveMessages(ownerId, messages);
      allMessages.push(...messages);
      cursor = next;
      if (messages.length < SYNC_BATCH_SIZE) break;
    }
    return allMessages;
  })().finally(() => activeSyncs.delete(key));
  activeSyncs.set(key, run);
  return run;
};

// ============================================
// SEND ONE PENDING MESSAGE
// ============================================

const sendPendingMessage =
  async (
    ownerId,
    localMessage
  ) => {
    try {
      console.log(
        "📤 Syncing pending message:",
        localMessage.clientMessageId
      );

      const serverMessage =
        await sendMessageApi(
          localMessage.receiverId,
          {
            text:
              localMessage.text,

            clientMessageId:
              localMessage.clientMessageId,
          }
        );

      if (
        !serverMessage
      ) {
        throw new Error(
          "Server returned no message"
        );
      }

      // ======================================
      // IMPORTANT
      //
      // Replace local pending record with
      // MongoDB version.
      // ======================================

      await ChatStorage.updateMessage(
        ownerId,
        serverMessage
      );

      return serverMessage;

    } catch (error) {
      console.error(
        "❌ Pending message sync failed:",
        error
      );

      // ======================================
      // KEEP IT FAILED LOCALLY
      //
      // It can be retried later.
      // ======================================

      await ChatStorage.updateMessage(
        ownerId,
        {
          ...localMessage,

          status:
            "failed",
        }
      );

      return null;
    }
  };

// ============================================
// SYNC PENDING OUTGOING
// ============================================

export const syncPendingMessages =
  async (
    ownerId
  ) => {
    if (
      !navigator.onLine
    ) {
      return [];
    }

    const pending =
      await ChatStorage.getPendingMessages(
        ownerId
      );

    if (
      pending.length === 0
    ) {
      return [];
    }

    const synced = [];

    for (
      const localMessage of pending
    ) {
      const result =
        await sendPendingMessage(
          ownerId,
          localMessage
        );

      if (result) {
        synced.push(
          result
        );
      }
    }

    return synced;
  };

// ============================================
// FULL CHAT SYNC
// ============================================

export const syncChat =
  async ({
    ownerId,
    otherUserId,
  }) => {


    // ========================================
    // PENDING FIRST
    // ========================================

    // A failed outbox must not prevent incoming history recovery.
    try { await syncPendingMessages(ownerId); } catch (error) {
      console.warn("Outbox sync failed; continuing history recovery", error);
    }

    // ========================================
    // SERVER → LOCAL
    // ========================================

    const messages =
      await syncConversation({
        ownerId,
        otherUserId,
      });

    return {
      online: true,

      messages,
    };
  };

// ============================================
// GLOBAL PENDING SYNC
// ============================================

export const syncAllPending =
  async (
    ownerId
  ) => {
    if (
      !navigator.onLine
    ) {
      return [];
    }

    try {
      return await syncPendingMessages(
        ownerId
      );
    } catch (error) {
      console.error(
        "Global pending sync failed:",
        error
      );

      return [];
    }
  };