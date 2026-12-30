import {
  useEffect,
  useState,
  useCallback,
  useRef,
} from "react";

import TaskContext from "./taskContextBase";
import { Capacitor } from "@capacitor/core";
import { useAuth } from "./AuthContext";

import {
  getAuthToken,
} from "../services/sessionStorage";

import useAppLifecycle
  from "../hooks/useAppLifecycle";

import {
  getLocalTasks,
  createLocalTask,
  updateLocalTask,
  deleteLocalTask,
} from "../services/taskStorage/androidTaskStorage";

import {
  synchronizeTasks,
  taskRequest,
  assertTaskSession,
} from "../services/taskSync";

import {
  scheduleTaskNotification,
} from "../services/notificationService";

import {
  PRODUCTIVITY_CHANGE_EVENT,
} from "../services/productivityBackgroundSync";


const isAndroid =
  Capacitor.isNativePlatform() &&
  Capacitor.getPlatform() === "android";


export const TaskProvider = ({ children }) => {
  const { user } = useAuth();

  const ownerId = String(
    user?._id || user?.id || ""
  );

  return (
    <AccountTaskProvider
      key={ownerId || "anonymous"}
      ownerId={ownerId}
    >
      {children}
    </AccountTaskProvider>
  );
};


function AccountTaskProvider({
  ownerId,
  children,
}) {
  const [tasks, setTasks] = useState([]);

  const [loading, setLoading] = useState(
    Boolean(ownerId)
  );

  const [syncing, setSyncing] =
    useState(false);

  const [syncError, setSyncError] =
    useState(false);

  const mounted = useRef(false);

  const lifecycle = useAppLifecycle();

  const {
    initialized,
    isOnline,
    isActive,
  } = lifecycle;


  const refreshLocalTasks = useCallback(
    async () => {
      if (!ownerId) return [];

      const token = getAuthToken();

      assertTaskSession(ownerId, token);

      const data = await getLocalTasks(
        ownerId
      );

      assertTaskSession(ownerId, token);

      if (mounted.current) {
        setTasks(data);
      }

      return data;
    },
    [ownerId]
  );


  const refreshAfterMutation = useCallback(
    async () => {
      try {
        await refreshLocalTasks();

        return true;

      } catch (error) {
        console.warn(
          "[TaskContext] Post-mutation refresh postponed",
          error?.name || "Error"
        );

        return false;
      }
    },
    [refreshLocalTasks]
  );
  
useEffect(() => {

  if (
    !ownerId ||
    !isAndroid
  ) {
    return;
  }

  const refresh = (event) => {

    if (

      event?.type === PRODUCTIVITY_CHANGE_EVENT &&
      event.detail?.ownerId !== ownerId

    ) {
      return;
    }

    void refreshLocalTasks()

      .then(() => {

        if (
          mounted.current &&

          event?.type === PRODUCTIVITY_CHANGE_EVENT
        ) {

          console.info(

            "[TaskContext] Native SQLite refresh completed"
          );
        }
      })

      .catch(() => {

        console.warn(

          "[TaskContext] Local refresh postponed"
        );
      });
  };


  window.addEventListener(

    "taskflow:android-resume",

    refresh
  );

  window.addEventListener(

    PRODUCTIVITY_CHANGE_EVENT,

    refresh
  );

  return () => {

    window.removeEventListener(
      "taskflow:android-resume",
      refresh
    );


    window.removeEventListener(
      PRODUCTIVITY_CHANGE_EVENT,
      refresh
    );
  };

}, [
  ownerId,
  refreshLocalTasks,
]);


  const syncTasks = useCallback(
    async () => {
      if (
        !ownerId ||
        !isAndroid ||
        !initialized ||
        !isOnline ||
        !isActive
      ) {
        return;
      }

      const token = getAuthToken();

      if (!token) return;

      try {
        assertTaskSession(ownerId, token);

        if (mounted.current) {
          setSyncing(true);
        }

        await synchronizeTasks(
          ownerId,
          token
        );

        await refreshLocalTasks();

        if (mounted.current) {
          setSyncError(false);
        }

      } catch (error) {
        console.warn(
          `[TaskContext] Sync postponed. ` +
          `Status: ${error.response?.status ?? "none"}, ` +
          `Code: ${error.code ?? "none"}, ` +
          `Type: ${error.name ?? "unknown"}, ` +
          `Reason: ${error.message ?? "unknown"}`
        );

        if (mounted.current) {
          setSyncError(true);
        }

      } finally {
        if (mounted.current) {
          setSyncing(false);
        }
      }
    },
    [
      ownerId,
      initialized,
      isOnline,
      isActive,
      refreshLocalTasks,
    ]
  );


  const loadTasks = useCallback(
    async () => {
      if (!ownerId) return;

      const token = getAuthToken();

      try {
        if (isAndroid) {
          await refreshLocalTasks();

        } else {
          const data = await taskRequest(
            ownerId,
            token,
            "GET",
            "/tasks"
          );

          if (mounted.current) {
            setTasks(
              Array.isArray(data) ? data : []
            );
          }
        }

      } catch (error) {
        console.warn(
          "[TaskContext] Load failed",
          error.response?.status ?? null
        );

        if (mounted.current) {
          setSyncError(true);
        }

      } finally {
        if (mounted.current) {
          setLoading(false);
        }
      }
    },
    [ownerId, refreshLocalTasks]
  );

  useEffect(() => {
    if (
      !isAndroid ||
      !ownerId ||
      !initialized ||
      !isActive
    ) {
      return;
    }

    let cancelled = false;
    let refreshing = false;

    const recoverLocalTasks = async () => {
      if (
        cancelled ||
        refreshing ||
        !mounted.current
      ) {
        return;
      }

      refreshing = true;

      try {
        await refreshLocalTasks();

      } catch (error) {
        console.warn(
          "[TaskContext] Local recovery postponed",
          error?.name || "Error"
        );

      } finally {
        refreshing = false;
      }
    };

    const retryTimer = setInterval(
      recoverLocalTasks,
      10000
    );

    return () => {
      cancelled = true;

      clearInterval(retryTimer);
    };

  }, [
    ownerId,
    initialized,
    isActive,
    refreshLocalTasks,
  ]);


  useEffect(() => {
    mounted.current = true;

    const timer = ownerId
      ? setTimeout(() => {
          if (mounted.current) {
            void loadTasks();
          }
        }, 0)
      : null;

    return () => {
      mounted.current = false;

      if (timer !== null) {
        clearTimeout(timer);
      }
    };

  }, [ownerId, loadTasks]);


  useEffect(() => {
    if (
      !isAndroid ||
      !ownerId ||
      !initialized ||
      !isOnline ||
      !isActive
    ) {
      return;
    }

    let cancelled = false;

    const runSync = () => {
      if (
        !cancelled &&
        mounted.current
      ) {
        void syncTasks();
      }
    };

    const initialTimer = setTimeout(
      runSync,
      0
    );

    const retryTimer = setInterval(
      runSync,
      30000
    );

    return () => {
      cancelled = true;

      clearTimeout(initialTimer);
      clearInterval(retryTimer);
    };

  }, [
    ownerId,
    initialized,
    isOnline,
    isActive,
    syncTasks,
  ]);

  
  const addTask = async (taskData) => {
    const token = getAuthToken();

    assertTaskSession(ownerId, token);

    const task = isAndroid

      ? await createLocalTask(
          ownerId,
          taskData
        )

      : await taskRequest(
          ownerId,
          token,
          "POST",
          "/tasks",
          taskData
        );

    assertTaskSession(ownerId, token);

    if (isAndroid) {
      // Reflect the successful SQLite write
      // immediately in the UI.

      if (mounted.current) {
        setTasks((previous) => [
          {
            ...task,
            syncStatus: "pending",
          },

          ...previous.filter(
            (item) => item._id !== task._id
          ),
        ]);
      }

      // A refresh failure must not turn
      // a successful creation into an error.

      await refreshAfterMutation();

      void syncTasks();

    } else {
      if (mounted.current) {
        setTasks((previous) => [
          task,
          ...previous,
        ]);
      }
    }

    void scheduleTaskNotification(task)
      .catch(() => {
        console.warn(
          "[Tasks] Reminder scheduling failed"
        );
      });

    return task;
  };

  const editTask = async (
    id,
    updatedData
  ) => {
    const token = getAuthToken();

    assertTaskSession(ownerId, token);

    const updated = isAndroid

      ? await updateLocalTask(
          ownerId,
          id,
          updatedData
        )

      : await taskRequest(
          ownerId,
          token,
          "PUT",
          `/tasks/${id}`,
          updatedData
        );

    assertTaskSession(ownerId, token);

    if (isAndroid) {
      if (mounted.current) {
        setTasks((previous) =>
          previous.map((task) =>
            task._id === id

              ? {
                  ...updated,
                  syncStatus: "pending",
                }

              : task
          )
        );
      }

      await refreshAfterMutation();

      void syncTasks();

    } else {
      if (mounted.current) {
        setTasks((previous) =>
          previous.map((task) =>
            task._id === id
              ? updated
              : task
          )
        );
      }
    }

    return updated;
  };

  const removeTask = async (id) => {
    const token = getAuthToken();

    assertTaskSession(ownerId, token);

    if (isAndroid) {
      await deleteLocalTask(
        ownerId,
        id
      );

      assertTaskSession(ownerId, token);

      if (mounted.current) {
        setTasks((previous) =>
          previous.filter(
            (task) => task._id !== id
          )
        );
      }

      await refreshAfterMutation();

      void syncTasks();

    } else {
      await taskRequest(
        ownerId,
        token,
        "DELETE",
        `/tasks/${id}`
      );

      assertTaskSession(ownerId, token);

      if (mounted.current) {
        setTasks((previous) =>
          previous.filter(
            (task) => task._id !== id
          )
        );
      }
    }
  };

  const toggleComplete = async (id) => {
    const task = tasks.find(
      (item) => item._id === id
    );

    if (!task) return;

    return editTask(id, {
      completed: !task.completed,
    });
  };


  const pendingCount = tasks.filter(
    (task) =>
      task.syncStatus === "pending"
  ).length;


  return (
    <TaskContext.Provider
      value={{
        tasks,
        loading,

        syncing,
        syncError,
        pendingCount,

        isOffline: isAndroid && !isOnline,

        loadTasks,
        syncTasks,

        addTask,
        editTask,
        removeTask,
        toggleComplete,
      }}
    >
      {children}
    </TaskContext.Provider>
  );
}

