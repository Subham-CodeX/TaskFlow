import {
  initializeAppLifecycle,
} from "../services/appLifecycle";
// INITIALIZE ANDROID APPLICATION LIFECYCLE

initializeAppLifecycle().catch((error) => {
  console.error(
    "Android lifecycle initialization failed:",
    error
  );
});

// ANDROID CHAT SOCKET INTEGRATION

export {
  connectSocket,
  disconnectSocket,
} from "../services/socket";
