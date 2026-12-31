import api from "./api";

export const getChatMessages = async (
  userId,
  options = {}
) => {
  if (!userId) {
    throw new Error("User ID is required");
  }

  const {
    limit = 100,
    before = null,
    beforeId = null,
    afterCreatedAt = null,
    afterId = null,
    changes = false,
  } = options;

  const params = { limit };
  if (changes) params.changes = "1";

  if (before) {
    params.before = before;
    if (beforeId) params.beforeId = beforeId;
  }

  if (afterCreatedAt && afterId) {
    params.afterCreatedAt = afterCreatedAt;
    params.afterId = afterId;
  }

  const response = await api.get(
    `/messages/${userId}`,
    { params }
  );

  const messages = response.data?.messages;

  if (!Array.isArray(messages)) {
    throw new Error(
      "Invalid chat history response from server"
    );
  }

  return messages;
};


export const sendMessageApi = async (
  userId,
  {
    text,
    clientMessageId,
    replyTo = null,
  }
) => {
  if (
    !userId ||
    !text?.trim() ||
    !clientMessageId
  ) {
    throw new Error(
      "Invalid message payload"
    );
  }

  const payload = {
    text: text.trim(),

    clientMessageId,

    replyTo: replyTo
      ? {
          messageId:
            replyTo.messageId || null,

          clientMessageId:
            replyTo.clientMessageId || null,
        }
      : null,
  };

  const response = await api.post(
    `/messages/${userId}`,
    payload
  );

  const message =
    response.data?.message;

  if (!message) {
    throw new Error(
      "Server returned no saved message"
    );
  }

  return message;
};


export const getSequenceChanges = async (userId, afterSequence, limit = 200) => {
  const {data} = await api.get(`/messages/${userId}`, {params:{afterSequence,limit}});
  if (data?.sequenceSync !== true || !Array.isArray(data.messages) || !Number.isSafeInteger(data.nextCursor) || data.nextCursor < afterSequence) throw new Error("Invalid sequence response; deploy Stage 4 backend first");
  return data;
};

export const deleteMessagesApi = async (
  userId,
  clientMessageIds,
  mode
) => {
  if (
    !userId ||

    !Array.isArray(clientMessageIds) ||

    clientMessageIds.length === 0 ||

    clientMessageIds.length > 100 ||

    !["me", "everyone"].includes(mode)
  ) {
    throw new Error(
      "Invalid message deletion request"
    );
  }

  const ids = [
    ...new Set(clientMessageIds)
  ];

  const response = await api.post(
    `/messages/${userId}/delete`,

    {
      clientMessageIds: ids,

      mode,
    }
  );

  const data = response.data;

  if (
    data?.success !== true ||

    data.mode !== mode ||

    data.deletedCount !== ids.length ||

    !Array.isArray(data.messages) ||

    data.messages.length !== ids.length
  ) {
    throw new Error(
      "Invalid deletion response"
    );
  }

  const returnedIds = new Set(
    data.messages.map(
      (message) =>
        message.clientMessageId
    )
  );

  if (
    ids.some(
      (id) => !returnedIds.has(id)
    )
  ) {
    throw new Error(
      "Deletion response mismatch"
    );
  }

  return data;
};

