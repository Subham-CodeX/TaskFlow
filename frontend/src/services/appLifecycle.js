import { Capacitor } from "@capacitor/core";
import { App } from "@capacitor/app";
import { Network } from "@capacitor/network";

console.warn(
  "[TASKFLOW LIFECYCLE] SERVICE LOADED"
);

let state = {
  isActive: true,
  isOnline: true,
  connectionType: "unknown",
  initialized: false,
};

let initialization = null;

const subscribers = new Set();
const nativeListeners = [];

const updateState = (changes) => {
  const previous = { ...state };

  state = {
    ...state,
    ...changes,
  };

  subscribers.forEach((listener) => {
    try {
      listener({ ...state }, previous);
    } catch (error) {
      console.error("Lifecycle listener error:", error);
    }
  });
};

const initializeNative = async () => {
  const appState = await App.getState();
  const networkState = await Network.getStatus();

  updateState({
    isActive: appState.isActive,
    isOnline: networkState.connected,
    connectionType: networkState.connectionType,
  });

  const appListener = await App.addListener(
    "appStateChange",
    ({ isActive }) => {
      updateState({ isActive });

      console.log(
        isActive
          ? "TaskFlow entered foreground"
          : "TaskFlow entered background"
      );
    }
  );

  nativeListeners.push(appListener);

  const networkListener = await Network.addListener(
    "networkStatusChange",
    (status) => {
      updateState({
        isOnline: status.connected,
        connectionType: status.connectionType,
      });

      console.log("Network changed:", status);
    }
  );

  nativeListeners.push(networkListener);

  const latestApp = await App.getState();
  const latestNetwork = await Network.getStatus();

  updateState({
    isActive: latestApp.isActive,
    isOnline: latestNetwork.connected,
    connectionType: latestNetwork.connectionType,
  });
};


const handleOnline = () => {
  updateState({ isOnline: true });
};

const handleOffline = () => {
  updateState({ isOnline: false });
};

const handleVisibility = () => {
  updateState({
    isActive: document.visibilityState === "visible",
  });
};

const initializeWeb = () => {
  updateState({
    isActive: document.visibilityState === "visible",
    isOnline: navigator.onLine,
  });

  window.addEventListener("online", handleOnline);
  window.addEventListener("offline", handleOffline);

  document.addEventListener(
    "visibilitychange",
    handleVisibility
  );
};

export const initializeAppLifecycle = () => {
  if (initialization) {
    return initialization;
  }

  initialization = (async () => {
    try {
      if (Capacitor.isNativePlatform()) {
        await initializeNative();
      } else {
        initializeWeb();
      }

      updateState({ initialized: true });

      return { ...state };
    } catch (error) {
      for (const listener of nativeListeners.splice(0)) {
        await listener.remove().catch(console.error);
      }

      initialization = null;

      throw error;
    }
  })();

  return initialization;
};

export const getAppLifecycle = () => ({
  ...state,
});

export const isAppActive = () => state.isActive;

export const isNetworkAvailable = () => state.isOnline;

export const subscribeAppLifecycle = (listener) => {
  subscribers.add(listener);

  return () => {
    subscribers.delete(listener);
  };
};
