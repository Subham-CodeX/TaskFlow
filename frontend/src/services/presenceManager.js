import {
  getSocket,
  subscribeSocket,
} from "./socket";

import {
  getAppLifecycle,
  subscribeAppLifecycle,
} from "./appLifecycle";

import {
  getAuthToken,
  getCachedSession,
} from "./sessionStorage";

const HEARTBEAT_INTERVAL = 15000;

const SNAPSHOT_INTERVAL = 5000;

const ACK_TIMEOUT = 4000;

const SNAPSHOT_MAX_AGE = 15000;


const EMPTY_STATE = {
  ownerId: null,
  available: false,
  users: {},
};

let presenceState = EMPTY_STATE;

let activeSession = null;

const subscribers = new Set();


export const getPresenceSnapshot = () =>
  presenceState;


export const subscribePresence = (
  listener
) => {
  subscribers.add(listener);

  return () => {
    subscribers.delete(listener);
  };
};


const publish = (nextState) => {
  presenceState = nextState;

  for (const listener of subscribers) {
    try {
      listener();
    } catch (error) {
      console.warn(
        "[Presence] Listener failed"
      );
    }
  }
};

const clearPresence = (
  ownerId = null
) => {
  publish({
    ownerId,
    available: false,
    users: {},
  });
};

export const startPresence = (
  rawOwnerId
) => {
  stopPresence();

  const ownerId = String(
    rawOwnerId || ""
  );

  const sessionToken = getAuthToken();

  if (!ownerId || !sessionToken) {
    return () => {};
  }

  const session = {
    ownerId,
    stopped: false,
    cleanup: null,
  };

  activeSession = session;

  let generation = 0;

  let announcedSocket = null;

  let snapshotInProgress = false;

  let lastSnapshotAt = 0;


  const isCurrent = () => {
    const cached = getCachedSession();

    return (
      activeSession === session &&
      !session.stopped &&
      getAuthToken() === sessionToken &&
      String(cached?.userId || "") ===
        ownerId
    );
  };


  const getAuthorizedSocket = () => {
    const socket = getSocket();

    if (
      !socket ||
      socket.auth?.token !== sessionToken
    ) {
      return null;
    }

    return socket;
  };


  const canPublishPresence = () => {
    const lifecycle = getAppLifecycle();

    const socket = getAuthorizedSocket();

    return Boolean(
      isCurrent() &&
      lifecycle.initialized &&
      lifecycle.isActive &&
      lifecycle.isOnline &&
      socket?.connected
    );
  };


  const announceInactive = () => {
    const socket = announcedSocket;

    announcedSocket = null;

    if (socket?.connected) {
      socket.emit(
        "presence:update",
        {
          active: false,
        }
      );
    }
  };


  const resetPresence = () => {
    generation += 1;

    snapshotInProgress = false;

    lastSnapshotAt = 0;

    announceInactive();

    if (activeSession === session) {
      clearPresence(ownerId);
    }
  };


  const sendHeartbeat = () => {
    if (!canPublishPresence()) {
      return;
    }

    const socket = getAuthorizedSocket();

    announcedSocket = socket;

    socket.volatile.emit(
      "presence:update",
      {
        active: true,
      }
    );
  };


  const refreshSnapshot = () => {
    if (
      !canPublishPresence() ||
      snapshotInProgress
    ) {
      return;
    }

    const socket = getAuthorizedSocket();

    const requestGeneration = generation;

    snapshotInProgress = true;

    socket.timeout(ACK_TIMEOUT).emit(
      "presence:snapshot",

      (error, response) => {
        if (
          requestGeneration !== generation ||
          !isCurrent() ||
          socket !== getAuthorizedSocket()
        ) {
          return;
        }

        snapshotInProgress = false;

        if (!canPublishPresence()) {
          resetPresence();

          return;
        }

        if (
          error ||
          response?.success !== true ||
          !Array.isArray(response.users)
        ) {
          if (
            Date.now() - lastSnapshotAt >
              SNAPSHOT_MAX_AGE
          ) {
            clearPresence(ownerId);
          }

          return;
        }

        const users = Object.create(null);

        for (const item of response.users) {
          if (!item?.userId) continue;

          users[String(item.userId)] =
            item.online === true;
        }

        lastSnapshotAt = Date.now();

        publish({
          ownerId,
          available: true,
          users,
        });
      }
    );
  };


  const activate = () => {
    if (!canPublishPresence()) {
      return;
    }

    const socket = getAuthorizedSocket();

    if (
      announcedSocket &&
      announcedSocket !== socket
    ) {
      resetPresence();
    }

    announcedSocket = socket;

    // Reliable initial announcement.
    socket.emit(
      "presence:update",
      {
        active: true,
      }
    );

    refreshSnapshot();
  };


  const unsubscribeSocket =
    subscribeSocket((event) => {
      if (!isCurrent()) {
        resetPresence();

        return;
      }

      if (
        event.type === "disconnect" ||
        event.type === "connect_error" ||
        event.type === "socket_changed"
      ) {
        resetPresence();
      }

      if (
        event.type === "connect" ||
        event.type === "reconnect" ||
        event.type === "socket_changed"
      ) {
        activate();
      }
    });


  const unsubscribeLifecycle =
    subscribeAppLifecycle(
      (next, previous) => {
        if (!isCurrent()) {
          resetPresence();

          return;
        }

        if (
          !next.isActive ||
          !next.isOnline
        ) {
          resetPresence();

          return;
        }

        const resumed =
          next.isActive &&
          !previous.isActive;

        const reconnected =
          next.isOnline &&
          !previous.isOnline;

        const initialized =
          next.initialized &&
          !previous.initialized;

        if (
          resumed ||
          reconnected ||
          initialized
        ) {
          activate();
        }
      }
    );


  const heartbeatTimer = setInterval(
    () => {
      if (!canPublishPresence()) {
        resetPresence();

        return;
      }

      sendHeartbeat();
    },

    HEARTBEAT_INTERVAL
  );


  const snapshotTimer = setInterval(
    () => {
      if (!canPublishPresence()) {
        resetPresence();

        return;
      }

      if (
        lastSnapshotAt &&
        Date.now() - lastSnapshotAt >
          SNAPSHOT_MAX_AGE
      ) {
        clearPresence(ownerId);
      }

      refreshSnapshot();
    },

    SNAPSHOT_INTERVAL
  );


  session.cleanup = () => {
    generation += 1;

    announceInactive();

    clearInterval(heartbeatTimer);

    clearInterval(snapshotTimer);

    unsubscribeSocket();

    unsubscribeLifecycle();
  };


  clearPresence(ownerId);

  activate();

  console.info(
    "[Presence] Manager started"
  );


  return () => {
    if (activeSession === session) {
      stopPresence();
    }
  };
};


export const stopPresence = () => {
  const session = activeSession;

  if (!session) return;

  session.stopped = true;

  activeSession = null;

  session.cleanup?.();

  clearPresence();

  console.info(
    "[Presence] Manager stopped"
  );
};
