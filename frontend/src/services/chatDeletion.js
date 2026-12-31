import ChatStorage from "./chatStorage/chatStorage";

import {
  getCachedSession,
  getAuthToken,
} from "./sessionStorage";

export const deleteChatMessages = async ({
  ownerId,
  otherUserId,
  clientMessageIds,
  mode,
}) => {
  const owner = String(ownerId || "");

  const other = String(otherUserId || "");

  const session = getCachedSession();

  const token = getAuthToken();

  if (
    !session ||
    !token ||
    session.token !== token ||
    String(session.userId) !== owner
  ) {
    throw new Error(
      "Invalid or expired chat session"
    );
  }

  if (
    !owner ||
    !other ||
    owner === other
  ) {
    throw new Error(
      "Invalid conversation"
    );
  }

  if (!["me", "everyone"].includes(mode)) {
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
      "Select between 1 and 100 messages"
    );
  }


  const result =
    await ChatStorage.deleteLocalMessages(
      owner,
      other,
      clientMessageIds,
      mode
    );

  const currentSession =
    getCachedSession();

  if (
    getAuthToken() !== token ||
    String(currentSession?.userId) !== owner
  ) {
    throw new Error(
      "Chat session changed"
    );
  }

  console.info(
    `[ChatDeletion] Local deletion completed. Mode: ${mode}. Count: ${result.deletedCount}`
  );

  return result;
};
