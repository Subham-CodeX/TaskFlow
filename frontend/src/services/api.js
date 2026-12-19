
import axios from "axios";

import {
  getAuthToken,
  invalidateSession,
} from "./sessionStorage";

const API = axios.create({
  baseURL: `${import.meta.env.VITE_API_URL}/api`,
  timeout: 20000,
});


const isPublicAuthRequest = (url = "") => {
  const path = url.split("?")[0];

  return (
    path.startsWith("/auth/") &&
    path !== "/auth/me"
  );
};


API.interceptors.request.use(
  (config) => {
    const token = getAuthToken();

    if (
      token &&
      !isPublicAuthRequest(config.url)
    ) {
      config.headers.Authorization =
        `Bearer ${token}`;
    }

    return config;
  },

  (error) => Promise.reject(error)
);


API.interceptors.response.use(
  (response) => response,

  (error) => {
    const status = error.response?.status;

    const config = error.config;

    const authorization =
      config?.headers?.get?.("Authorization") ||
      config?.headers?.Authorization;

    const requestToken =
      typeof authorization === "string" &&
      authorization.startsWith("Bearer ")
        ? authorization.slice(7)
        : null;

    // Only invalidate the session belonging
    // to the rejected authenticated request.

    if (
      status === 401 &&
      requestToken &&
      !isPublicAuthRequest(config?.url)
    ) {
      invalidateSession(requestToken);
    }

    // Network failures and server errors
    // must not clear the saved session.

    return Promise.reject(error);
  }
);


export const getTasks = async () => {
  const response = await API.get("/tasks");

  return response.data;
};

export const createTask = async (taskData) => {
  const response = await API.post(
    "/tasks",
    taskData
  );

  return response.data;
};

export const updateTask = async (
  taskId,
  updatedData
) => {
  const response = await API.put(
    `/tasks/${taskId}`,
    updatedData
  );

  return response.data;
};

export const deleteTask = async (taskId) => {
  const response = await API.delete(
    `/tasks/${taskId}`
  );

  return response.data;
};

export const toggleTaskComplete = async (
  taskId,
  completed
) => {
  const response = await API.put(
    `/tasks/${taskId}`,
    { completed }
  );

  return response.data;
};


export const getProfile = async () => {
  const response = await API.get(
    "/users/profile"
  );

  return response.data;
};

export const updateProfile = async (
  profileData
) => {
  const response = await API.put(
    "/users/profile",
    profileData
  );

  return response.data;
};

export const changePassword = async (
  currentPassword,
  newPassword
) => {
  const response = await API.put(
    "/users/change-password",
    {
      currentPassword,
      newPassword,
    }
  );

  return response.data;
};


export const uploadProfileImage = async (
  file
) => {
  const formData = new FormData();

  formData.append("profileImage", file);

  const response = await API.post(
    "/users/profile/image",
    formData
  );

  return response.data;
};

export default API;
