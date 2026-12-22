import ChatStorage from
  "./chatStorage/chatStorage";

import {
  getConnectedUsers,
} from "./connectionApi";

import {
  getAuthToken,
  getCachedSession,
} from "./sessionStorage";

import {
  isNetworkAvailable,
} from "./appLifecycle";

import {
  cacheProfileImage,
} from "./profileImageCache";

const listeners = new Set();

const activeSyncs = new Map();

const imageJobs = new Map();

const isAuthorized = (
  ownerId,
  token
) => {
  const session = getCachedSession();

  return Boolean(
    token &&
    getAuthToken() === token &&
    String(session?.userId || "") ===
      String(ownerId)
  );
};


export const subscribeContactUpdates =
  (listener) => {
    listeners.add(listener);

    return () => {
      listeners.delete(listener);
    };
  };

const publish = (ownerId) => {
  for (const listener of listeners) {
    try {
      listener(String(ownerId));
    } catch {
      console.warn(
        "[Contacts] Listener failed"
      );
    }
  }
};


export const loadCachedContacts =
  async (ownerId) => {
    const token = getAuthToken();

    if (!isAuthorized(ownerId, token)) {
      return [];
    }

    const contacts =
      await ChatStorage
        .getCachedConnectedUsers(ownerId);

    return isAuthorized(ownerId, token)
      ? contacts
      : [];
  };


const downloadProfilePictures = async (
  ownerId,
  contacts,
  token
) => {
  for (const contact of contacts) {
    if (
      !isAuthorized(ownerId, token) ||
      !isNetworkAvailable()
    ) {
      break;
    }

    const user = contact.user;

    if (
      !user.profileImage ||
      user.localProfileImage
    ) {
      continue;
    }

    const localImage =
      await cacheProfileImage({
        ownerId,
        userId: user._id,
        imageUrl: user.profileImage,
      });

    if (
      !isAuthorized(ownerId, token)
    ) {
      break;
    }

    if (!localImage) continue;

    await ChatStorage
      .updateCachedProfileImage(
        ownerId,
        user._id,
        user.profileImage,
        localImage
      );

    publish(ownerId);
  }
};


const performContactSync = async (
  ownerId,
  token
) => {
  if (
    !isAuthorized(ownerId, token) ||
    !isNetworkAvailable()
  ) {
    return loadCachedContacts(ownerId);
  }

  const previous =
    await loadCachedContacts(ownerId);

  const response =
    await getConnectedUsers();

  if (
    !isAuthorized(ownerId, token)
  ) {
    return [];
  }

  if (
    response?.success !== true ||
    !Array.isArray(response.users)
  ) {
    throw new Error(
      "Invalid connected users response"
    );
  }

  const previousMap = new Map(
    previous.map((item) => [
      String(item.user._id),
      item.user,
    ])
  );

  const contacts = response.users
    .filter((item) => item?.user?._id)
    .map((item) => {
      const user = item.user;

      const oldUser = previousMap.get(
        String(user._id)
      );

      return {
        connectionId:
          item.connectionId,

        user: {
          _id: String(user._id),

          name: user.name || "User",

          role: user.role || "",

          bio: user.bio || "",

          profileImage:
            user.profileImage || "",

          localProfileImage:
            oldUser?.profileImage ===
              user.profileImage
              ? oldUser.localProfileImage
              : "",
        },
      };
    });

  if (
    !isAuthorized(ownerId, token)
  ) {
    return [];
  }

  const savedContacts =
    await ChatStorage
      .replaceCachedConnectedUsers(
        ownerId,
        contacts
      );

  if (
    !isAuthorized(ownerId, token)
  ) {
    return [];
  }

  publish(ownerId);

  // Image downloads must not block
  // centralized message recovery.

  if (!imageJobs.has(ownerId)) {
    const job = downloadProfilePictures(
      ownerId,
      savedContacts,
      token
    )
      .catch(() => {
        console.warn(
          "[Contacts] Image caching interrupted"
        );
      })
      .finally(() => {
        imageJobs.delete(ownerId);
      });

    imageJobs.set(ownerId, job);
  }

  console.info(
    "[Contacts] Directory synchronized:",
    savedContacts.length
  );

  return savedContacts;
};


export const syncConnectedContacts =
  (ownerId) => {
    const owner = String(ownerId || "");

    const token = getAuthToken();

    if (
      !isAuthorized(owner, token)
    ) {
      return Promise.resolve([]);
    }

    const existing =
      activeSyncs.get(owner);

    if (existing?.token === token) {
      return existing.promise;
    }

    const promise = Promise.resolve()
      .then(() =>
        performContactSync(owner, token)
      )
      .finally(() => {
        if (
          activeSyncs.get(owner)?.promise ===
          promise
        ) {
          activeSyncs.delete(owner);
        }
      });

    activeSyncs.set(owner, {
      token,
      promise,
    });

    return promise;
  };


export const removeCachedContact =
  async (ownerId, userId) => {
    const token = getAuthToken();

    if (
      !isAuthorized(ownerId, token)
    ) {
      return;
    }

    await ChatStorage
      .removeCachedConnectedUser(
        ownerId,
        userId
      );

    publish(ownerId);
  };
