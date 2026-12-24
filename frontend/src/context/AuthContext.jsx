import {
  createContext,
  useContext,
  useEffect,
  useCallback,
  useRef,
  useState,
} from "react";

import { Capacitor } from "@capacitor/core";
import API from "../services/api";
import useAppLifecycle from "../hooks/useAppLifecycle";

import {
  getAuthToken,
  getCachedSession,
  restoreSession,
  saveSession,
  clearSession,
  isTokenExpired,
} from "../services/sessionStorage";

import {
  connectSocket,
  disconnectSocket,
  revokePushRegistration,
} from "@taskflow/session";

console.warn(
  "[TASKFLOW AUTH] NEW AUTH CONTEXT LOADED"
);
const AuthContext = createContext(null);

const isAndroid =
  Capacitor.getPlatform() === "android";

export function AuthProvider({ children }) {
  const [user, setUser] = useState(null);

  const [loading, setLoading] = useState(true);

  const [bootstrapped, setBootstrapped] =
    useState(false);

  const [sessionStatus, setSessionStatus] =
    useState("loading");

  const generationRef = useRef(0);

  const requestRef = useRef(null);

  const {
    isOnline,
    isActive,
    initialized,
  } = useAppLifecycle();

  
  const logout = useCallback(async () => {

    const logoutToken = getAuthToken();

    const logoutSession = getCachedSession();

    const logoutOwnerId =
      logoutSession?.userId;

    generationRef.current += 1;

    requestRef.current?.controller.abort();

    requestRef.current = null;

    // Revoke FCM push notification registration.

    const pushCleanup =
      revokePushRegistration(
        logoutToken,
        logoutOwnerId
      ).catch((error) => {
        console.warn(
          "[FCM] Push registration cleanup failed:",
          error
        );
      });

    disconnectSocket();

    const clearing = clearSession();

    setUser(null);

    setSessionStatus("unauthenticated");

    setLoading(false);

    // Complete both cleanup operations independently.

    await Promise.allSettled([
      clearing,
      pushCleanup,
    ]);

  }, []);


  const verifySession = useCallback(() => {
    const token = getAuthToken();

    if (!token || isTokenExpired(token)) {
      return logout().then(() => null);
    }

    if (requestRef.current?.token === token) {
      return requestRef.current.promise;
    }

    requestRef.current?.controller.abort();

    const controller = new AbortController();

    const generation = generationRef.current;

    const isCurrent = () =>
      !controller.signal.aborted &&
      generationRef.current === generation &&
      getAuthToken() === token;

    const promise = (async () => {
      try {
        const response = await API.get(
          "/auth/me",
          {
            signal: controller.signal,
            timeout: 15000,
          }
        );

        if (!isCurrent()) return null;

        const verifiedUser = await saveSession(
          token,
          response.data.user
        );

        if (!isCurrent()) return null;

        setUser(verifiedUser);

        setSessionStatus("authenticated");

        connectSocket(token);

        console.info(
          "[Auth] Server session verified"
        );

        return verifiedUser;
      } catch (error) {
        if (!isCurrent()) return null;

        const status = error.response?.status;

        // Only rejected authentication
        // should invalidate the session.

        if (status === 401 || status === 403) {
          await logout();

          return null;
        }

        const temporaryFailure =
          !error.response ||
          status === 408 ||
          status === 429 ||
          status >= 500;

        const cachedSession =
          isAndroid && temporaryFailure
            ? getCachedSession()
            : null;

        if (cachedSession) {
          setUser(cachedSession.user);

          setSessionStatus("offline");

          console.info(
            "[Auth] Using cached offline session"
          );

          return cachedSession.user;
        }

        setUser(null);

        setSessionStatus("unavailable");

        return null;
      } finally {
        if (isCurrent()) {
          setLoading(false);
        }
      }
    })();

    requestRef.current = {
      token,
      controller,
      promise,
    };

    const cleanup = () => {
      if (
        requestRef.current?.controller ===
        controller
      ) {
        requestRef.current = null;
      }
    };

    promise.then(cleanup, cleanup);

    return promise;
  }, [logout]);

  useEffect(() => {
    let cancelled = false;

    const generation = generationRef.current;

    const bootstrap = async () => {
      try {
        // Native session recovery must happen
        // before any network verification.

        const session = isAndroid
          ? await restoreSession()
          : null;

        if (
          cancelled ||
          generationRef.current !== generation
        ) {
          return;
        }

        if (session) {
          setUser(session.user);

          setSessionStatus("offline");

          setLoading(false);

          console.info(
            "[Auth] Offline session restored"
          );
        } else {
          const token = getAuthToken();

          if (!token || isTokenExpired(token)) {
            await logout();
          }
        }
      } catch (error) {
        console.error(
          "[Auth] Bootstrap error:",
          error
        );

        if (
          !cancelled &&
          generationRef.current === generation
        ) {
          const cached = isAndroid
            ? getCachedSession()
            : null;

          setUser(cached?.user || null);

          setSessionStatus(
            cached ? "offline" : "unavailable"
          );

          setLoading(false);
        }
      } finally {
        if (!cancelled) {
          setBootstrapped(true);
        }
      }
    };

    bootstrap();

    return () => {
      cancelled = true;
    };
  }, [logout]);


  useEffect(() => {
    if (!bootstrapped || !initialized) {
      return;
    }

    const token = getAuthToken();

    if (!token) {
      setLoading(false);

      return;
    }

    if (isOnline && isActive) {
      verifySession();

      return;
    }

    const cachedSession = isAndroid
      ? getCachedSession()
      : null;

    if (cachedSession) {
      setUser(cachedSession.user);

      setSessionStatus("offline");
    } else {
      setSessionStatus("unavailable");
    }

    setLoading(false);
  }, [
    bootstrapped,
    initialized,
    isOnline,
    isActive,
    verifySession,
  ]);


  useEffect(() => {
    const handleInvalidSession = () => {
      logout().catch(console.error);
    };

    window.addEventListener(
      "taskflow:session-invalidated",
      handleInvalidSession
    );

    return () => {
      window.removeEventListener(
        "taskflow:session-invalidated",
        handleInvalidSession
      );
    };
  }, [logout]);


  const login = async (email, password) => {
    const generation = generationRef.current;

    const response = await API.post(
      "/auth/login",
      {
        email,
        password,
      }
    );

    if (generationRef.current !== generation) {
      throw new Error("Session changed");
    }

    generationRef.current += 1;

    const loginGeneration =
      generationRef.current;

    requestRef.current?.controller.abort();

    requestRef.current = null;

    const { token, user: loginUser } =
      response.data;

    disconnectSocket();

    // IMPORTANT: Wait until native storage is complete.

    const savedUser = await saveSession(
      token,
      loginUser
    );

    if (
      generationRef.current !== loginGeneration ||
      getAuthToken() !== token
    ) {
      throw new Error("Session changed");
    }

    setUser(savedUser);

    setSessionStatus("authenticated");

    setLoading(false);

    connectSocket(token);

    return response.data;
  };

  const register = async (
    name,
    email,
    password
  ) => {
    const response = await API.post(
      "/auth/register",
      {
        name,
        email,
        password,
      }
    );

    return response.data;
  };

  const refreshUser = async () => {
    if (!getAuthToken()) return null;

    return verifySession();
  };

  const retrySession = async () => {
    if (!getAuthToken()) return null;

    setLoading(true);

    return verifySession();
  };

  return (
    <AuthContext.Provider
      value={{
        user,

        loading: loading || !bootstrapped,

        login,
        register,
        logout,
        refreshUser,
        retrySession,

        isOnline,
        isActive,
        sessionStatus,

        isOffline:
          !isOnline ||
          sessionStatus === "offline",

        isAuthenticated: Boolean(user),
      }}
    >
      {children}
    </AuthContext.Provider>
  );
}

export function useAuth() {
  return useContext(AuthContext);
}
