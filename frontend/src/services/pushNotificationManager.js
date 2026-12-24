import { Capacitor } from "@capacitor/core";

import {
  PushNotifications,
} from "@capacitor/push-notifications";

import {
  LocalNotifications,
} from "@capacitor/local-notifications";

import {
  Preferences,
} from "@capacitor/preferences";

import axios from "axios";

import {
  getAuthToken,
  getCachedSession,
} from "./sessionStorage";

import {
  getAppLifecycle,
  subscribeAppLifecycle,
} from "./appLifecycle";

import {
  isViewingConversation,
} from "./activeConversation";

const CHANNEL_ID =
  "taskflow_chat_messages_v1";

const TOKEN_KEY =
  "taskflow_fcm_registration_v1";

const TAP_KEY =
  "taskflow_pending_notification_v1";

const API_URL =
  `${import.meta.env.VITE_API_URL}/api`;

const seenMessages = new Map();

const tapListeners = new Set();

let currentSession = null;

let registrationQueue = Promise.resolve();

let nextNotificationId =
  Math.floor(Date.now() % 1000000000);


const pushRequest = (
  path,
  data,
  token
) =>
  axios.post(
    `${API_URL}/push/${path}`,
    data,
    {
      timeout: 8000,

      headers: {
        Authorization: `Bearer ${token}`,
      },
    }
  );


export const subscribeNotificationTap =
  (listener) => {
    tapListeners.add(listener);

    return () => {
      tapListeners.delete(listener);
    };
  };

const publishTap = () => {
  for (const listener of tapListeners) {
    listener();
  }
};

const saveNotificationTap = async (
  data
) => {
  if (
    data?.type !== "chat_message" ||
    !data.senderId ||
    !data.receiverId ||
    !data.messageId
  ) {
    return;
  }

  await Preferences.set({
    key: TAP_KEY,

    value: JSON.stringify({
      senderId: String(data.senderId),

      receiverId: String(data.receiverId),

      messageId: String(data.messageId),

      createdAt: Date.now(),
    }),
  });

  publishTap();
};

export const getPendingNotificationTap =
  async () => {
    const result =
      await Preferences.get({
        key: TAP_KEY,
      });

    try {
      return result.value
        ? JSON.parse(result.value)
        : null;
    } catch {
      return null;
    }
  };

export const clearPendingNotificationTap =
  async () => {
    await Preferences.remove({
      key: TAP_KEY,
    });
  };


const createChatChannel = async () => {
  await PushNotifications.createChannel({
    id: CHANNEL_ID,

    name: "Chat messages",

    description:
      "New TaskFlow chat messages",

    importance: 4,

    visibility: 0,

    vibration: true,
  });
};

export const startPushNotifications = (
  rawOwnerId
) => {
  if (
    !Capacitor.isNativePlatform() ||
    Capacitor.getPlatform() !== "android"
  ) {
    return () => {};
  }

  const ownerId = String(
    rawOwnerId || ""
  );

  const authToken = getAuthToken();

  if (!ownerId || !authToken) {
    return () => {};
  }

  const session = {
    ownerId,
    authToken,
    stopped: false,
    handles: [],
    deviceToken: null,
  };

  currentSession = session;

  let registering = false;

  let lastRegisteredAt = 0;


  const isCurrent = () => {
    const cached = getCachedSession();

    return Boolean(
      currentSession === session &&
      !session.stopped &&
      getAuthToken() === authToken &&
      String(cached?.userId || "") ===
        ownerId
    );
  };

  const registerToken = (token) => {
    const operation =
      registrationQueue.then(
        async () => {
          if (!isCurrent()) return;

          session.deviceToken = token;

          const previous =
            await Preferences.get({
              key: TOKEN_KEY,
            });

          let oldRegistration = null;

          try {
            oldRegistration = JSON.parse(
              previous.value || "null"
            );
          } catch {
            // Ignore invalid cache.
          }

          if (!isCurrent()) return;

          await pushRequest(
            "register",
            { token },
            authToken
          );

          if (!isCurrent()) return;

          await Preferences.set({
            key: TOKEN_KEY,

            value: JSON.stringify({
              ownerId,
              token,
            }),
          });

          if (
            oldRegistration?.ownerId === ownerId &&
            oldRegistration.token &&
            oldRegistration.token !== token
          ) {
            await pushRequest(
              "unregister",
              {
                token: oldRegistration.token,
              },
              authToken
            ).catch(() => {});
          }

          lastRegisteredAt = Date.now();

          console.info(
            "[FCM] Device token synchronized"
          );
        }
      );

    registrationQueue =
      operation.catch(() => {});

    return operation;
  };

  const handleForegroundNotification =
    async (notification) => {
      const data = notification?.data;

      if (
        !isCurrent() ||
        data?.type !== "chat_message" ||
        String(data.receiverId) !== ownerId ||
        !data.messageId
      ) {
        return;
      }

      const lifecycle = getAppLifecycle();

      if (!lifecycle.isActive) {
        return;
      }

      if (
        isViewingConversation(
          ownerId,
          data.senderId
        )
      ) {
        return;
      }

      const key =
        `${ownerId}:${data.messageId}`;

      if (seenMessages.has(key)) {
        return;
      }

      seenMessages.set(key, Date.now());

      if (seenMessages.size > 500) {
        const first =
          seenMessages.keys().next().value;

        seenMessages.delete(first);
      }

      nextNotificationId += 1;

      await LocalNotifications.schedule({
        notifications: [
          {
            id: nextNotificationId,

            title: "TaskFlow",

            body:
              "You have a new chat message",

            channelId: CHANNEL_ID,

            smallIcon: "ic_stat_taskflow",

            extra: {
              type: "chat_message",

              senderId: data.senderId,

              receiverId: data.receiverId,

              messageId: data.messageId,
            },
          },
        ],
      });
    };

  const register = async () => {
    if (
      !isCurrent() ||
      registering ||
      !getAppLifecycle().isOnline
    ) {
      return;
    }

    registering = true;

    try {
      let permission =
        await PushNotifications.checkPermissions();

      if (permission.receive === "prompt") {
        permission =
          await PushNotifications.requestPermissions();
      }

      if (
        permission.receive !== "granted" ||
        !isCurrent()
      ) {
        return;
      }

      await PushNotifications.register();

    } catch {
      console.warn(
        "[FCM] Registration unavailable"
      );

    } finally {
      registering = false;
    }
  };

  const addListener = async (
    listenerPromise
  ) => {
    const handle = await listenerPromise;

    if (session.stopped) {
      await handle.remove();
    } else {
      session.handles.push(handle);
    }
  };

  const initialize = async () => {
    await addListener(
      PushNotifications.addListener(
        "registration",

        (result) => {
          if (!isCurrent()) return;

          registerToken(result.value)
            .catch(() => {
              console.warn(
                "[FCM] Token sync deferred"
              );
            });
        }
      )
    );

    await addListener(
      PushNotifications.addListener(
        "registrationError",

        () => {
          console.warn(
            "[FCM] Native registration failed"
          );
        }
      )
    );

    await addListener(
      PushNotifications.addListener(
        "pushNotificationReceived",

        (notification) => {
          handleForegroundNotification(
            notification
          ).catch(() => {});
        }
      )
    );

    await addListener(
      PushNotifications.addListener(
        "pushNotificationActionPerformed",

        (event) => {
          saveNotificationTap(
            event.notification?.data
          ).catch(() => {});
        }
      )
    );

    await addListener(
      LocalNotifications.addListener(
        "localNotificationActionPerformed",

        (event) => {
          saveNotificationTap(
            event.notification?.extra
          ).catch(() => {});
        }
      )
    );

    if (!isCurrent()) return;

    await createChatChannel();

    await register();

    console.info(
      "[FCM] Notification manager started"
    );
  };

  const unsubscribeLifecycle =
    subscribeAppLifecycle(
      (next, previous) => {
        if (
          !isCurrent() ||
          !next.isOnline ||
          !next.isActive
        ) {
          return;
        }

        const recovered =
          !previous.isOnline ||
          !previous.isActive ||
          !previous.initialized;

        if (!recovered) return;

        if (
          !session.deviceToken ||
          Date.now() - lastRegisteredAt >
            60 * 60 * 1000
        ) {
          register();
        }
      }
    );

  initialize().catch(() => {
    console.warn(
      "[FCM] Initialization failed"
    );
  });

  return () => {
    session.stopped = true;

    unsubscribeLifecycle();

    for (const handle of session.handles) {
      handle.remove().catch(() => {});
    }

    if (currentSession === session) {
      currentSession = null;
    }

    console.info(
      "[FCM] Notification manager stopped"
    );
  };
};

export const revokePushRegistration =
  async (authToken, ownerId) => {
    if (
      Capacitor.getPlatform() !== "android"
    ) {
      return;
    }

    const session = currentSession;

    if (
      session &&
      session.ownerId === String(ownerId)
    ) {
      session.stopped = true;
    }

    await registrationQueue;

    try {
      const result =
        await Preferences.get({
          key: TOKEN_KEY,
        });

      const registration = JSON.parse(
        result.value || "null"
      );

      if (
        authToken &&
        registration?.token &&
        registration.ownerId ===
          String(ownerId)
      ) {
        await pushRequest(
          "unregister",

          {
            token: registration.token,
          },

          authToken
        ).catch(() => {});
      }

    } finally {

      await PushNotifications.unregister()
        .catch(() => {});

      await Preferences.remove({
        key: TOKEN_KEY,
      });

      await clearPendingNotificationTap();
    }
  };
