import ChatStorage from "./chatStorage/chatStorage";

import {
  getChatMessages,
  getSequenceChanges,
  sendMessageApi,
} from "./messageApi";

import {
  getAuthToken,
  getCachedSession,
} from "./sessionStorage";

import {
  scheduleBackgroundSync,
} from "./backgroundSync";

const generateClientMessageId = () => {
  if (
    globalThis.crypto &&
    typeof globalThis.crypto.randomUUID ===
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


export const createLocalMessage = async ({
  ownerId,
  receiverId,
  text,
  replyTo = null,
}) => {

  const accountId =
    String(ownerId);

  const session =
    getCachedSession();

  const sessionToken =
    getAuthToken();

  if (
    !session ||
    !sessionToken ||
    String(session.userId) !== accountId
  ) {

    throw new Error(
      "Invalid chat session"
    );

  }

  const clientMessageId =
    generateClientMessageId();

  const now =
    new Date().toISOString();

  const localMessage = {

    messageId: null,

    clientMessageId,

    senderId: accountId,

    receiverId: String(receiverId),

    text: String(text).trim(),

    replyTo,

    status: "pending",

    createdAt: now,

    deliveredAt: null,

    readAt: null,

  };

  const savedMessage =
    await ChatStorage.saveMessage(

      accountId,

      localMessage

    );

  const currentSession =
    getCachedSession();

  if (
    getAuthToken() === sessionToken &&
    String(currentSession?.userId) === accountId
  ) {
    try {
      const scheduled =
        await scheduleBackgroundSync(accountId);

      if (!scheduled) {
        console.warn(
          "[BackgroundSync] Message saved; scheduling deferred"
        );
      }
    } catch (error) {
      console.warn(
        "[BackgroundSync] Scheduling failed; message preserved",
        error
      );
    }
  }

  return savedMessage;

};


const SYNC_BATCH_SIZE = 200;

// Prevent duplicate conversation synchronization.

const activeSyncs = new Map();

// Prevent duplicate pending-message synchronization.

const activePendingSyncs = new Map();

const assertSyncSession = (
  sessionToken,
  ownerId
) => {
  const currentSession =
    getCachedSession();

  if (
    !sessionToken ||
    getAuthToken() !== sessionToken ||
    !currentSession ||
    String(currentSession.userId) !==
      String(ownerId)
  ) {
    throw new Error(
      "Chat synchronization session changed"
    );
  }
};


export const syncConversation = ({
  ownerId,
  otherUserId,
}) => {
  const key = JSON.stringify([
    String(ownerId),
    String(otherUserId),
  ]);

  if (activeSyncs.has(key)) {
    return activeSyncs.get(key);
  }

  const run = (async () => {

    const sessionToken = getAuthToken();

    const assertSession = () => {
      assertSyncSession(sessionToken, ownerId);
    };

    assertSession();

    const zero =
      "000000000000000000000000";

    const epoch = {
      createdAt: new Date(0).toISOString(),
      id: zero,
    };

    let saved;

    try {
      saved = JSON.parse(
        await ChatStorage.getLastSync(
          ownerId,
          otherUserId
        )
      );
    } catch {
      saved = null;
    }

    assertSession();

    const recent = [];

    const remember = (messages) => {
      recent.push(...messages);

      if (
        recent.length > SYNC_BATCH_SIZE
      ) {
        recent.splice(
          0,
          recent.length - SYNC_BATCH_SIZE
        );
      }
    };


    let state =
      saved?.version === 5
        ? saved
        : {
            version: 5,

            legacyCursor: epoch,

            legacyComplete: false,

            sequence: 0,
          };

    const persist = () => {
      assertSession();

      return ChatStorage.setLastSync(
        ownerId,
        otherUserId,
        JSON.stringify(state)
      );
    };


    while (!state.legacyComplete) {
      const cursor = state.legacyCursor;

      // Verify session before server request.

      assertSession();

      const messages =
        await getChatMessages(
          otherUserId,
          {
            limit: SYNC_BATCH_SIZE,

            afterCreatedAt:
              cursor.createdAt,

            afterId: cursor.id,

            changes: false,
          }
        );

      // Verify session after server response.

      assertSession();

      if (messages.length) {
        const last = messages.at(-1);

        const next = {
          createdAt: last.createdAt,

          id: last.id,
        };

        if (
          !next.createdAt ||
          !next.id ||
          JSON.stringify(next) ===
            JSON.stringify(cursor)
        ) {
          throw new Error(
            "Legacy cursor did not advance"
          );
        }

        assertSession();

        await ChatStorage.saveMessages(
          ownerId,
          messages
        );

        assertSession();

        remember(messages);

        state.legacyCursor = next;
      }

      state.legacyComplete =
        messages.length < SYNC_BATCH_SIZE;

      await persist();
    }

    // Never advance the cursor on socket events.
    // Only ordered server pages can advance it.

    while (true) {
      // Verify session before server request.

      assertSession();

      const page =
        await getSequenceChanges(
          otherUserId,
          state.sequence,
          SYNC_BATCH_SIZE
        );

      // Verify session after server response.

      assertSession();

      if (page.messages.length) {
        if (
          page.nextCursor <= state.sequence
        ) {
          throw new Error(
            "Sequence cursor did not advance"
          );
        }

        assertSession();

        await ChatStorage.saveMessages(
          ownerId,
          page.messages
        );

        assertSession();

        remember(page.messages);

        state.sequence = page.nextCursor;

        await persist();

      } else if (page.hasMore) {
        throw new Error(
          "Empty sequence page"
        );
      }

      if (!page.hasMore) {
        break;
      }
    }

    assertSession();

    return recent;

  })().finally(() => {
    activeSyncs.delete(key);
  });

  activeSyncs.set(key, run);

  return run;
};

const getSendableMessage = async (
  ownerId,
  clientMessageId
) => {
  const latest =
    await ChatStorage.findByClientMessageId(
      ownerId,
      clientMessageId
    );

  if (!latest) {
    return null;
  }

  if (
    latest.deletedForEveryone ||

    latest.status === "cancelled"
  ) {
    return null;
  }

  if (
    !["pending", "failed"].includes(
      latest.status
    )
  ) {
    return null;
  }

  return latest;
};

const sendPendingMessage = async (
  ownerId,
  localMessage,
  sessionToken
) => {
  try {
    assertSyncSession(
      sessionToken,
      ownerId
    );

    const currentSession =
      getCachedSession();

    if (
      String(currentSession?.userId) !==
        String(ownerId) ||

      String(localMessage.senderId) !==
        String(ownerId)
    ) {
      return null;
    }

    const latestMessage =
      await getSendableMessage(
        ownerId,
        localMessage.clientMessageId
      );

    assertSyncSession(
      sessionToken,
      ownerId
    );

    if (
      !latestMessage ||

      String(latestMessage.senderId) !==
        String(ownerId)
    ) {
      console.info(
        "[ChatSync] Pending send skipped"
      );

      return null;
    }

    localMessage = latestMessage;

    if (
      localMessage.replyTo &&

      !localMessage.replyTo.messageId &&

      localMessage.replyTo.clientMessageId
    ) {
      const originalMessage =
        await ChatStorage.findByClientMessageId(
          ownerId,
          localMessage.replyTo.clientMessageId
        );

      assertSyncSession(
        sessionToken,
        ownerId
      );

      if (!originalMessage?.messageId) {

        return null;
      }

      localMessage = {
        ...localMessage,

        replyTo: {
          ...localMessage.replyTo,

          messageId:
            originalMessage.messageId,
        },
      };
    }

    const currentMessage =
      await getSendableMessage(
        ownerId,
        localMessage.clientMessageId
      );

    assertSyncSession(
      sessionToken,
      ownerId
    );

    if (
      !currentMessage ||

      String(currentMessage.senderId) !==
        String(ownerId)
    ) {
      console.info(
        "[ChatSync] Deleted or completed message skipped"
      );

      return null;
    }

    localMessage = {
      ...currentMessage,

      replyTo: localMessage.replyTo,
    };

    console.log(
      "📤 Syncing pending message:",
      localMessage.clientMessageId
    );

    const serverMessage =
      await sendMessageApi(
        localMessage.receiverId,
        {
          text: localMessage.text,

          clientMessageId:
            localMessage.clientMessageId,

          replyTo:
            localMessage.replyTo || null,
        }
      );

    assertSyncSession(
      sessionToken,
      ownerId
    );

    if (!serverMessage) {
      throw new Error(
        "Server returned no message"
      );
    }

    const savedMessage =
      await ChatStorage.updateMessage(
        ownerId,
        serverMessage
      );

    assertSyncSession(
      sessionToken,
      ownerId
    );

    return savedMessage;

  } catch (error) {
    const currentSession =
      getCachedSession();

    if (
      !sessionToken ||

      getAuthToken() !== sessionToken ||

      String(currentSession?.userId) !==
        String(ownerId)
    ) {
      console.warn(
        "[ChatSync] Pending sync stopped: session changed"
      );

      return null;
    }

    const status =
      error?.response?.status;

    const temporaryFailure =
      !status ||

      status === 408 ||

      status === 429 ||

      status >= 500;

    if (
      temporaryFailure ||

      status === 401
    ) {
      console.warn(
        "[ChatSync] Message preserved for recovery"
      );

      return null;
    }

    console.warn(
      "[ChatSync] Pending message rejected",
      {
        status:
          error?.response?.status ?? null,

        code:
          error?.code ?? null,
      }
    );

    const latest =
      await ChatStorage.findByClientMessageId(
        ownerId,
        localMessage.clientMessageId
      );

    assertSyncSession(
      sessionToken,
      ownerId
    );

    if (
      latest &&

      String(latest.senderId) ===
        String(ownerId) &&

      !latest.deletedForEveryone &&

      latest.status !== "cancelled" &&

      ["pending", "failed"].includes(
        latest.status
      )
    ) {
      await ChatStorage.updateMessage(
        ownerId,
        {
          ...latest,

          status: "failed",
        }
      );
    }

    return null;
  }
};


const performPendingSync = async (
  ownerId
) => {

  const sessionToken = getAuthToken();

  if (!sessionToken) {
    return [];
  }

  if (!navigator.onLine) {
    return [];
  }

  const pending =
    await ChatStorage.getPendingMessages(
      ownerId
    );

  if (
    getAuthToken() !== sessionToken
  ) {
    return [];
  }

  if (pending.length === 0) {
    return [];
  }

  const synced = [];

  for (const localMessage of pending) {

    if (
      getAuthToken() !== sessionToken
    ) {
      break;
    }

    const result =
      await sendPendingMessage(
        ownerId,
        localMessage,
        sessionToken
      );

    if (
      getAuthToken() !== sessionToken
    ) {
      break;
    }

    if (result) {
      synced.push(result);
    }
  }

  return synced;
};


export const syncPendingMessages = (
  ownerId
) => {
  const key = String(ownerId);

  // Reuse an existing synchronization operation
  // instead of starting another one.

  if (activePendingSyncs.has(key)) {
    return activePendingSyncs.get(key);
  }

  const promise = Promise.resolve()
    .then(() => performPendingSync(key))
    .finally(() => {
      activePendingSyncs.delete(key);
    });

  activePendingSyncs.set(
    key,
    promise
  );

  return promise;
};


export const syncChat = async ({
  ownerId,
  otherUserId,
}) => {
  const sessionToken = getAuthToken();

  assertSyncSession(sessionToken, ownerId);


  // A failed outbox must not prevent
  // incoming history recovery.

  try {
    await syncPendingMessages(ownerId);

  } catch (error) {
    console.warn(
      "[ChatSync] Outbox sync failed; continuing history recovery",
      {
        status: error?.response?.status ?? null,
        code: error?.code ?? null,
      }
    );
  }

  // Prevent starting history recovery
  // under a different session.

  assertSyncSession(sessionToken, ownerId);


  const messages =
    await syncConversation({
      ownerId,
      otherUserId,
    });

  assertSyncSession(sessionToken, ownerId);

  return {
    online: true,

    messages,
  };
};


export const syncAllPending = async (
  ownerId
) => {
  if (!navigator.onLine) {
    return [];
  }

  try {
    return await syncPendingMessages(
      ownerId
    );

  } catch (error) {
    console.warn(
      "[ChatSync] Global pending sync failed",
      {
        status: error?.response?.status ?? null,
        code: error?.code ?? null,
      }
    );

    return [];
  }
};