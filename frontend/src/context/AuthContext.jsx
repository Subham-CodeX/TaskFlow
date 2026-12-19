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
  saveSession,
  clearSession,
  isTokenExpired,
} from "../services/sessionStorage";

import {
  connectSocket,
  disconnectSocket,
} from "@taskflow/session";


const AuthContext = createContext(null);

const isAndroid =
  Capacitor.getPlatform() === "android";

export function AuthProvider({ children }) {
  const [user, setUser] = useState(null);

  const [loading, setLoading] = useState(true);

  const [sessionStatus, setSessionStatus] =
    useState("loading");

  const requestRef = useRef(null);

  const generationRef = useRef(0);

  const {
    isOnline,
    isActive,
    initialized,
  } = useAppLifecycle();


  const logout = useCallback(() => {
    generationRef.current += 1;

    requestRef.current?.controller.abort();

    requestRef.current = null;

    disconnectSocket();

    clearSession();

    setUser(null);

    setSessionStatus("unauthenticated");

    setLoading(false);
  }, []);


  const verifySession = useCallback(() => {
    const token = getAuthToken();

    if (!token || isTokenExpired(token)) {
      logout();

      return Promise.resolve(null);
    }

    // Prevent duplicate verification requests.

    if (requestRef.current?.token === token) {
      return requestRef.current.promise;
    }

    requestRef.current?.controller.abort();

    const controller = new AbortController();

    const generation = generationRef.current;

    const isCurrentSession = () =>
      !controller.signal.aborted &&
      generationRef.current === generation &&
      getAuthToken() === token;

    const request = (async () => {
      try {
        const response = await API.get(
          "/auth/me",
          {
            signal: controller.signal,
          }
        );

        if (!isCurrentSession()) {
          return null;
        }

        const verifiedUser = saveSession(
          token,
          response.data.user
        );

        setUser(verifiedUser);

        setSessionStatus("authenticated");

        connectSocket(token);

        return verifiedUser;
      } catch (error) {
        if (!isCurrentSession()) {
          return null;
        }

        const status = error.response?.status;

        if (status === 401 || status === 403) {
          logout();

          return null;
        }

        const temporaryFailure =
          !error.response ||
          status === 408 ||
          status === 429 ||
          status >= 500;

        // Android offline recovery.

        const cachedSession =
          isAndroid && temporaryFailure
            ? getCachedSession()
            : null;

        if (cachedSession) {
          setUser(cachedSession.user);

          setSessionStatus("offline");

          return cachedSession.user;
        }

        setUser(null);

        setSessionStatus("unavailable");

        return null;
      } finally {
        if (isCurrentSession()) {
          setLoading(false);
        }
      }
    })();

    requestRef.current = {
      token,
      controller,
      promise: request,
    };

    request.finally(() => {
      if (
        requestRef.current?.controller ===
        controller
      ) {
        requestRef.current = null;
      }
    });

    return request;
  }, [logout]);


  useEffect(() => {
    if (!initialized) return;

    const token = getAuthToken();

    if (!token || isTokenExpired(token)) {
      logout();

      return;
    }

    const cachedSession = isAndroid
      ? getCachedSession()
      : null;

    // Restore local Android session immediately.

    if (cachedSession) {
      setUser(cachedSession.user);

      setSessionStatus("offline");

      setLoading(false);
    }

    // Verify with server when network is available.

    if (isOnline) {
      verifySession();
    } else if (!cachedSession) {
      setSessionStatus("unavailable");

      setLoading(false);
    }
  }, [
    initialized,
    isOnline,
    logout,
    verifySession,
  ]);


  useEffect(() => {
    if (
      initialized &&
      isActive &&
      isOnline &&
      getAuthToken()
    ) {
      verifySession();
    }
  }, [
    initialized,
    isActive,
    isOnline,
    verifySession,
  ]);


  useEffect(() => {
    const handleInvalidSession = () => {
      logout();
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
      throw new Error(
        "Authentication session changed"
      );
    }

    generationRef.current += 1;

    requestRef.current?.controller.abort();

    requestRef.current = null;

    const token = response.data.token;

    const authenticatedUser = saveSession(
      token,
      response.data.user
    );

    disconnectSocket();

    setUser(authenticatedUser);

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
    if (!getAuthToken()) {
      return null;
    }

    return verifySession();
  };


  const retrySession = async () => {
    if (!getAuthToken()) {
      return null;
    }

    setLoading(true);

    return verifySession();
  };


  return (
    <AuthContext.Provider
      value={{
        user,
        loading,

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
