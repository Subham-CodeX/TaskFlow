import { Capacitor } from "@capacitor/core";
import { Preferences } from "@capacitor/preferences";
import {
  cancelBackgroundSync,
  cancelAllBackgroundSync,
} from "./backgroundSync";

import {
  cancelProductivitySync,
  cancelAllProductivitySync,
} from "./productivityBackgroundSync";

console.warn(
  "[TASKFLOW SESSION] NATIVE STORAGE LOADED"
);

const TOKEN_KEY = "taskflowToken";
const SESSION_KEY = "taskflowSession_v1";

const isAndroid =
  Capacitor.getPlatform() === "android";

let storageQueue = Promise.resolve();

// Serialize native writes and removals.
const queueStorage = (operation) => {
  const result = storageQueue.then(operation);

  storageQueue = result.catch((error) => {
    console.error("Session storage error:", error);
  });

  return result;
};


export const getAuthToken = () => {
  return localStorage.getItem(TOKEN_KEY);
};


const decodeToken = (token) => {
  try {
    const payload = token
      .split(".")[1]
      .replace(/-/g, "+")
      .replace(/_/g, "/");

    const padded = payload.padEnd(
      Math.ceil(payload.length / 4) * 4,
      "="
    );

    return JSON.parse(atob(padded));
  } catch {
    return null;
  }
};

export const isTokenExpired = (token) => {
  if (!token) return true;

  const payload = decodeToken(token);

  if (
    !payload?.id ||
    !Number.isFinite(payload.exp)
  ) {
    return true;
  }

  return Date.now() >= payload.exp * 1000;
};

const validateSession = (session) => {
  if (!session?.token || !session?.user) {
    return false;
  }

  if (isTokenExpired(session.token)) {
    return false;
  }

  const payload = decodeToken(session.token);

  const userId =
    session.user._id || session.user.id;

  return (
    String(payload.id) === String(userId) &&
    String(session.userId) === String(userId)
  );
};

export const saveSession = async (token, user) => {
  const userId = user?._id || user?.id;

  const session = {
    token,
    userId: String(userId),

    user: {
      ...user,
      _id: String(userId),
      id: String(userId),
    },

    verifiedAt: Date.now(),
  };

  if (!validateSession(session)) {
    throw new Error("Invalid authentication session");
  }

  const serialized = JSON.stringify(session);
  let previousOwnerId = null;

    try {

      const previousRaw =
        localStorage.getItem(
          SESSION_KEY
        );

      if (previousRaw) {

        previousOwnerId =
          JSON.parse(previousRaw)?.userId ||
          null;

      }

    } catch {

      previousOwnerId = null;

    }

  // Existing API compatibility.
  localStorage.setItem(TOKEN_KEY, token);

  localStorage.setItem(
    SESSION_KEY,
    serialized
  );

  // Native Android persistence.
  if (isAndroid) {

    await queueStorage(async () => {

      await Preferences.set({

        key: SESSION_KEY,

        value: serialized,

      });

      if (
        previousOwnerId &&
        String(previousOwnerId) !== String(userId)
      ) {
        try {
         await Promise.allSettled([
            cancelBackgroundSync(
              String(previousOwnerId)
            ),

            cancelProductivitySync(
              String(previousOwnerId)
            ),
          ]);
        } catch (error) {
          console.warn(
            "[Session] Previous background sync cancellation failed",
            error
          );
        }
      }

    });

  }

  console.info("[Session] Session saved");

  return session.user;
};

export const getCachedSession = () => {
  try {
    const raw = localStorage.getItem(
      SESSION_KEY
    );

    if (!raw) return null;

    const session = JSON.parse(raw);

    if (!validateSession(session)) {
      return null;
    }

    if (session.token !== getAuthToken()) {
      return null;
    }

    return session;
  } catch {
    return null;
  }
};

export const restoreSession = async () => {
  if (isAndroid) {
    await storageQueue;

    const { value } = await Preferences.get({
      key: SESSION_KEY,
    });

    if (value) {
      try {
        let session;

        try {
          session = JSON.parse(value);
        } catch (error) {
          console.error(
            "[Session] Invalid native session JSON",
            error
          );

          await clearSession();

          return null;
        }

        if (!validateSession(session)) {
          await clearSession();

          console.warn(
            "[Session] Native session invalid or expired"
          );

          return null;
        }

        localStorage.setItem(
          TOKEN_KEY,
          session.token
        );

        localStorage.setItem(
          SESSION_KEY,
          value
        );

        console.info(
          "[Session] Native session restored"
        );

        return session;
      } catch (error) {
        console.error(
          "[Session] Native recovery failed",
          error
        );

        return null;
      }
    }
  }

  const cachedSession = getCachedSession();

  // Migrate existing Stage 1B session.
  if (cachedSession && isAndroid) {
    await queueStorage(() =>
      Preferences.set({
        key: SESSION_KEY,
        value: JSON.stringify(cachedSession),
      })
    );
  }

  return cachedSession;
};

export const updateCachedUser = async (user) => {
  const token = getAuthToken();

  if (!token || !user) {
    return null;
  }

  return saveSession(token, user);
};


export const clearSession = async () => {

  let previousOwnerId = null;

  try {

    const raw =
      localStorage.getItem(
        SESSION_KEY
      );

    if (raw) {

      const previousSession =
        JSON.parse(raw);

      previousOwnerId =
        previousSession?.userId || null;

    }

  } catch {

    previousOwnerId = null;

  }


  localStorage.removeItem(
    TOKEN_KEY
  );

  localStorage.removeItem(
    SESSION_KEY
  );

  if (isAndroid) {

    await queueStorage(async () => {

      await Preferences.remove({

        key: SESSION_KEY,

      });

      try {
        if (
          previousOwnerId &&
          /^[a-fA-F0-9]{24}$/.test(
            String(previousOwnerId)
          )
        ) {

          await Promise.allSettled([
            cancelBackgroundSync(
              String(previousOwnerId)
            ),

            cancelProductivitySync(
              String(previousOwnerId)
            ),
          ]);

        } else {

          await Promise.allSettled([
            cancelAllBackgroundSync(),
            cancelAllProductivitySync(),
          ]);
        }
      } catch (error) {
        console.warn(
          "[Session] Background sync cancellation failed",
          error
        );
      }

    });

  }

  console.info(
    "[Session] Session cleared"
  );

};


export const invalidateSession = (expectedToken) => {
  if (
    !expectedToken ||
    getAuthToken() !== expectedToken
  ) {
    return;
  }

  clearSession().catch(console.error);

  window.dispatchEvent(
    new Event("taskflow:session-invalidated")
  );
};
