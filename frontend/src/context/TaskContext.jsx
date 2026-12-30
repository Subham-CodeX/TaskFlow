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
      await refreshLocalTasks();

      void syncTasks();

    } else {
      setTasks((previous) => [
        task,
        ...previous,
      ]);
    }

    // Notification failures must not undo
    // a successfully saved task.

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
      await refreshLocalTasks();

      void syncTasks();

    } else {
      setTasks((previous) =>
        previous.map((task) =>
          task._id === id
            ? updated
            : task
        )
      );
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

      await refreshLocalTasks();

      void syncTasks();

    } else {
      await taskRequest(
        ownerId,
        token,
        "DELETE",
        `/tasks/${id}`
      );

      setTasks((previous) =>
        previous.filter(
          (task) => task._id !== id
        )
      );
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

