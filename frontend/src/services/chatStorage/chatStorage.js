import * as storage from "./androidSqliteStorage";

const ChatStorage = {
  initialize:
    async () => {
      if (
        storage.initializeDatabase
      ) {
        return storage.initializeDatabase();
      }

      return null;
    },

  saveMessage:
    (
      ownerId,
      message
    ) =>
      storage.saveMessage(
        ownerId,
        message
      ),

  saveMessages:
    (
      ownerId,
      messages
    ) =>
      storage.saveMessages(
        ownerId,
        messages
      ),

  getMessagePage: (ownerId, otherUserId, options) => storage.getMessagePage(ownerId, otherUserId, options),

  getMessages:
    (
      ownerId,
      otherUserId
    ) =>
      storage.getMessages(
        ownerId,
        otherUserId
      ),

  getPendingMessages:
    (ownerId) =>
      storage.getPendingMessages(
        ownerId
      ),

  updateMessage:
    (
      ownerId,
      message
    ) =>
      storage.updateMessage(
        ownerId,
        message
      ),

  findByClientMessageId:
    (
      ownerId,
      clientMessageId
    ) =>
      storage.findByClientMessageId(
        ownerId,
        clientMessageId
      ),

  findByMessageId:
    (
      ownerId,
      messageId
    ) =>
      storage.findByMessageId(
        ownerId,
        messageId
      ),

  getLastSync:
    (
      ownerId,
      otherUserId
    ) =>
      storage.getLastSync(
        ownerId,
        otherUserId
      ),

  setLastSync:
    (
      ownerId,
      otherUserId,
      value
    ) =>
      storage.setLastSync(
        ownerId,
        otherUserId,
        value
      ),

  clearUser:
    (ownerId) =>
      storage.clearUser(
        ownerId
      ),

  
  getCachedConnectedUsers: (ownerId) =>
    storage.getCachedConnectedUsers(
      ownerId
    ),

  replaceCachedConnectedUsers: (
    ownerId,
    connections
  ) =>
    storage.replaceCachedConnectedUsers(
      ownerId,
      connections
    ),

  updateCachedProfileImage: (
    ownerId,
    userId,
    remoteImage,
    localImage
  ) =>
    storage.updateCachedProfileImage(
      ownerId,
      userId,
      remoteImage,
      localImage
    ),

  removeCachedConnectedUser: (
    ownerId,
    userId
  ) =>
    storage.removeCachedConnectedUser(
      ownerId,
      userId
    ),


  deleteLocalMessages: (
    ownerId,
    otherUserId,
    clientMessageIds,
    mode
  ) =>
    storage.deleteLocalMessages(
      ownerId,
      otherUserId,
      clientMessageIds,
      mode
    ),

  getPendingDeletions: (
    ownerId
  ) =>
    storage.getPendingDeletions(
      ownerId
    ),

  acknowledgeDeletion: (
    ownerId,
    deletion
  ) =>
    storage.acknowledgeDeletion(
      ownerId,
      deletion
    ),

  getPendingDeletionCount: (
    ownerId
  ) =>
    storage.getPendingDeletionCount(
      ownerId
    ),

};

export default ChatStorage;