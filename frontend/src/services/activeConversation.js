let activeConversation = null;

export const setActiveConversation = (
  ownerId,
  otherUserId
) => {
  const conversation = {
    ownerId: String(ownerId),
    otherUserId: String(otherUserId),
  };

  activeConversation = conversation;

  return () => {
    if (
      activeConversation === conversation
    ) {
      activeConversation = null;
    }
  };
};

export const isViewingConversation = (
  ownerId,
  otherUserId
) => {
  return Boolean(
    activeConversation &&
    activeConversation.ownerId ===
      String(ownerId) &&
    activeConversation.otherUserId ===
      String(otherUserId)
  );
};
