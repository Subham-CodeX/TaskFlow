
const TOKEN_KEY = "taskflowToken";
const SESSION_KEY = "taskflowSession_v1";


export const getAuthToken = () => {
  return localStorage.getItem(TOKEN_KEY);
};


const decodeToken = (token) => {
  try {
    const payload = token.split(".")[1];

    const base64 = payload
      .replace(/-/g, "+")
      .replace(/_/g, "/");

    return JSON.parse(atob(base64));
  } catch {
    return null;
  }
};


export const isTokenExpired = (token) => {
  if (!token) return true;

  const payload = decodeToken(token);

  if (!payload?.id || !Number.isFinite(payload.exp)) {
    return true;
  }

  return Date.now() >= payload.exp * 1000;
};


export const saveSession = (token, user) => {
  const payload = decodeToken(token);

  const userId = user?._id || user?.id;

  if (
    !token ||
    !userId ||
    !payload ||
    String(payload.id) !== String(userId) ||
    isTokenExpired(token)
  ) {
    throw new Error("Invalid authentication session");
  }

  const session = {
    userId: String(userId),
    token,
    user: {
      ...user,
      id: String(userId),
      _id: String(userId),
    },
    verifiedAt: Date.now(),
  };

  localStorage.setItem(TOKEN_KEY, token);

  localStorage.setItem(
    SESSION_KEY,
    JSON.stringify(session)
  );

  return session.user;
};


export const getCachedSession = () => {
  try {
    const token = getAuthToken();

    const raw = localStorage.getItem(SESSION_KEY);

    if (!token || !raw || isTokenExpired(token)) {
      return null;
    }

    const session = JSON.parse(raw);
    const payload = decodeToken(token);

    if (
      session.token !== token ||
      String(session.userId) !== String(payload.id) ||
      String(session.user?._id || session.user?.id) !==
        String(payload.id)
    ) {
      return null;
    }

    return session;
  } catch (error) {
    console.error("Session recovery failed:", error);

    return null;
  }
};

export const updateCachedUser = (user) => {
  const token = getAuthToken();

  if (!token || !user) {
    return null;
  }

  return saveSession(token, user);
};

export const clearSession = () => {
  localStorage.removeItem(TOKEN_KEY);
  localStorage.removeItem(SESSION_KEY);
};

export const invalidateSession = (expectedToken) => {
  if (
    !expectedToken ||
    getAuthToken() !== expectedToken
  ) {
    return;
  }

  clearSession();

  window.dispatchEvent(
    new Event("taskflow:session-invalidated")
  );
};
