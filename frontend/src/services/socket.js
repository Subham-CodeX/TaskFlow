import { io } from "socket.io-client";

let socket = null;

const listeners = new Set();

// NOTIFY SOCKET STATE SUBSCRIBERS

const notifyListeners = (event) => {
  listeners.forEach((listener) => {
    try {
      listener(event);
    } catch (error) {
      console.error(
        "Socket listener error:",
        error
      );
    }
  });
};

// CREATE SOCKET

const createSocket = (token) => {
  const instance = io(
    import.meta.env.VITE_API_URL,
    {
      autoConnect: false,

      transports: [
        "websocket",
        "polling",
      ],

      auth: {
        token,
      },

      reconnection: true,

      reconnectionAttempts: Infinity,

      reconnectionDelay: 1000,

      reconnectionDelayMax: 5000,

      timeout: 10000,
    }
  );


  instance.on("connect", () => {
    console.log(
      "✅ Socket.IO connected:",
      instance.id
    );

    notifyListeners({
      type: "connect",
    });
  });


  instance.on("disconnect", (reason) => {
    console.log(
      "🔴 Socket.IO disconnected:",
      reason
    );

    notifyListeners({
      type: "disconnect",
      reason,
    });
  });


  instance.on("connect_error", (error) => {
    console.error(
      "❌ Socket.IO connection error:",
      error.message
    );

    notifyListeners({
      type: "connect_error",
      error,
    });
  });

  // RECONNECT ATTEMPT
  

  instance.io.on(
    "reconnect_attempt",
    (attempt) => {
      console.log(
        "🔄 Socket reconnect attempt:",
        attempt
      );
    }
  );

  // RECONNECT

  instance.io.on("reconnect", (attempt) => {
    console.log(
      "🟢 Socket reconnected after attempt:",
      attempt
    );

    notifyListeners({
      type: "reconnect",
      attempt,
    });
  });

  return instance;
};

// CONNECT SOCKET

export const connectSocket = (token) => {
  if (!token) {
    return null;
  }

  if (
    socket &&
    socket.auth?.token !== token
  ) {
    const previousSocket = socket;

    socket = null;

    previousSocket.removeAllListeners();

    previousSocket.disconnect();

    notifyListeners({
      type: "socket_changed",
    });
  }

  // Reuse existing socket.

  if (socket) {
    if (
      !socket.connected &&
      !socket.active
    ) {
      socket.connect();
    }

    return socket;
  }

  // Create new socket.

  socket = createSocket(token);

  // Let the sync manager attach message listeners
  // before the connection starts.

  notifyListeners({
    type: "socket_changed",
  });

  socket.connect();

  return socket;
};

// GET SOCKET

export const getSocket = () => {
  return socket;
};

// SOCKET CONNECTED?

export const isSocketConnected = () => {
  return Boolean(
    socket &&
    socket.connected
  );
};

// SUBSCRIBE SOCKET STATE

export const subscribeSocket = (listener) => {
  listeners.add(listener);

  return () => {
    listeners.delete(listener);
  };
};

// FORCE RECONNECT

export const reconnectSocket = () => {
  if (
    socket &&
    !socket.connected
  ) {
    socket.connect();
  }
};

// DISCONNECT SOCKET

export const disconnectSocket = () => {
  const previousSocket = socket;

  socket = null;

  if (previousSocket) {
    previousSocket.removeAllListeners();

    previousSocket.disconnect();
  }

  notifyListeners({
    type: "disconnect",
    reason: "manual disconnect",
  });

  notifyListeners({
    type: "socket_changed",
  });
};