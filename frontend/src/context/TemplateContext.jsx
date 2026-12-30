import {
  useEffect,
  useState,
  useCallback,
  useRef,
} from "react";

import TemplateContext
  from "./templateContextBase";

import { useAuth } from "./AuthContext";

import { useTasks } from "../hooks/useTasks";

import useAppLifecycle
  from "../hooks/useAppLifecycle";

import {
  getAuthToken,
} from "../services/sessionStorage";

import {
  getLocalTemplates,
  getLocalTemplate,
  getPendingTemplates,
  createLocalTemplate,
  updateLocalTemplate,
  deleteLocalTemplate,
} from "../services/templateStorage/androidTemplateStorage";

import {
  synchronizeTemplates,
  assertTemplateSession,
} from "../services/templateSync";

import {
  PRODUCTIVITY_CHANGE_EVENT,
} from "../services/productivityBackgroundSync";

export function TemplateProvider({
  children,
}) {
  const { user } = useAuth();

  const ownerId = String(
    user?._id || user?.id || ""
  );

  return (
    <AccountTemplateProvider
      key={ownerId || "anonymous"}
      ownerId={ownerId}
    >
      {children}
    </AccountTemplateProvider>
  );
}


function AccountTemplateProvider({
  ownerId,
  children,
}) {
  const { addTask } = useTasks();

  const [templates, setTemplates] =
    useState([]);

  const [loading, setLoading] =
    useState(Boolean(ownerId));

  const [syncing, setSyncing] =
    useState(false);

  const [syncError, setSyncError] =
    useState(false);

  const [pendingCount, setPendingCount] =
    useState(0);

  const mounted = useRef(false);

  const syncRunning = useRef(false);

  const lifecycle = useAppLifecycle();

  const {
    initialized,
    isOnline,
    isActive,
  } = lifecycle;


  const refreshLocalTemplates = useCallback(
    async () => {
      if (!ownerId) {
        return [];
      }

      const token = getAuthToken();

      assertTemplateSession(
        ownerId,
        token
      );

      const data =
        await getLocalTemplates(ownerId);

      const pending =
        await getPendingTemplates(ownerId);

      assertTemplateSession(
        ownerId,
        token
      );

      if (mounted.current) {
        setTemplates(data);

        setPendingCount(pending.length);
      }

      return data;
    },
    [ownerId]
  );


useEffect(() => {

  if (!ownerId) {
    return;
  }

  const refresh = (event) => {

    if (

      event?.type === PRODUCTIVITY_CHANGE_EVENT &&
      event.detail?.ownerId !== ownerId

    ) {
      return;
    }

    void refreshLocalTemplates()

      .then(() => {

        if (
          mounted.current &&

          event?.type === PRODUCTIVITY_CHANGE_EVENT
        ) {

          console.info(

            "[TemplateContext] Native SQLite refresh completed"
          );
        }
      })

      .catch(() => {

        console.warn(

          "[TemplateContext] Local refresh postponed"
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
  refreshLocalTemplates,
]);


  const loadTemplates = useCallback(
    async () => {
      if (!ownerId) {
        return;
      }

      try {
        await refreshLocalTemplates();

      } catch (error) {
        console.warn(
          "[TemplateContext] Load failed:",
          error.name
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
    [
      ownerId,
      refreshLocalTemplates,
    ]
  );

  const syncTemplates = useCallback(
    async () => {
      if (
        !ownerId ||
        !initialized ||
        !isOnline ||
        !isActive ||
        !mounted.current ||
        syncRunning.current
      ) {
        return;
      }

      const token = getAuthToken();

      if (!token) {
        return;
      }

      syncRunning.current = true;

      try {
        assertTemplateSession(
          ownerId,
          token
        );

        setSyncing(true);

        const result =
          await synchronizeTemplates(
            ownerId,
            token
          );

        assertTemplateSession(
          ownerId,
          token
        );

        await refreshLocalTemplates();

        if (mounted.current) {
          setSyncError(
            result.deferred > 0
          );
        }

      } catch (error) {
        console.warn(
          `[TemplateContext] Sync postponed. ` +
          `Status: ${
            error.response?.status ?? "none"
          }, ` +
          `Code: ${
            error.code ?? "none"
          }, ` +
          `Type: ${
            error.name ?? "unknown"
          }`
        );

        if (mounted.current) {
          setSyncError(true);
        }

        try {
          assertTemplateSession(
            ownerId,
            token
          );

          await refreshLocalTemplates();

        } catch {
          // Session or database unavailable.
        }

      } finally {
        syncRunning.current = false;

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
      refreshLocalTemplates,
    ]
  );


  useEffect(() => {
    mounted.current = true;

    const timer = ownerId
      ? setTimeout(() => {
          if (mounted.current) {
            void loadTemplates();
          }
        }, 0)
      : null;

    return () => {
      mounted.current = false;

      if (timer !== null) {
        clearTimeout(timer);
      }
    };
  }, [
    ownerId,
    loadTemplates,
  ]);


  useEffect(() => {
    if (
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
        void syncTemplates();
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
    syncTemplates,
  ]);


  const addTemplate = async (
    templateData
  ) => {
    const token = getAuthToken();

    assertTemplateSession(
      ownerId,
      token
    );

    const template =
      await createLocalTemplate(
        ownerId,
        templateData
      );

    assertTemplateSession(
      ownerId,
      token
    );

    await refreshLocalTemplates();

    void syncTemplates();

    return template;
  };


  const editTemplate = async (
    id,
    changes
  ) => {
    const token = getAuthToken();

    assertTemplateSession(
      ownerId,
      token
    );

    const updated =
      await updateLocalTemplate(
        ownerId,
        id,
        changes
      );

    assertTemplateSession(
      ownerId,
      token
    );

    await refreshLocalTemplates();

    void syncTemplates();

    return updated;
  };


  const removeTemplate = async (id) => {
    const token = getAuthToken();

    assertTemplateSession(
      ownerId,
      token
    );

    await deleteLocalTemplate(
      ownerId,
      id
    );

    assertTemplateSession(
      ownerId,
      token
    );

    await refreshLocalTemplates();

    void syncTemplates();
  };


  const createFromTemplate = async (
    id,
    date
  ) => {
    const token = getAuthToken();

    assertTemplateSession(
      ownerId,
      token
    );

    const template =
      await getLocalTemplate(
        ownerId,
        id
      );

    assertTemplateSession(
      ownerId,
      token
    );

    if (!template) {
      throw new Error(
        "Template not found"
      );
    }

    if (
      typeof date !== "string" ||
      !/^\d{4}-\d{2}-\d{2}$/.test(date)
    ) {
      throw new Error(
        "Valid task date is required"
      );
    }


    const task = await addTask({
      title: template.title,

      description: template.description,

      category: template.category,

      priority: template.priority,

      date,

      startTime: template.startTime,

      endTime: template.endTime,

      completed: false,
      isTemplate: false,
    });

    console.info(
      "[TemplateContext] Task created from local template"
    );

    return task;
  };

  return (
    <TemplateContext.Provider
      value={{
        templates,
        loading,

        syncing,
        syncError,
        pendingCount,

        isOffline: !isOnline,

        loadTemplates,
        syncTemplates,

        addTemplate,
        editTemplate,
        removeTemplate,
        createFromTemplate,
      }}
    >
      {children}
    </TemplateContext.Provider>
  );
}