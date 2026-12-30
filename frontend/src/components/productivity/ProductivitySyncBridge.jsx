import { useEffect } from "react";

import {
  useAuth,
} from "../../context/AuthContext";

import useAppLifecycle
  from "../../hooks/useAppLifecycle";

import {
  scheduleProductivitySync,
  schedulePeriodicProductivitySync,

  subscribeProductivityChanges,
  getProductivityChange,
  PRODUCTIVITY_CHANGE_EVENT,

} from "../../services/productivityBackgroundSync";

import {
  getCachedSession,
  getAuthToken,
} from "../../services/sessionStorage";

const UI_REFRESH_DELAY = 250;
const CHANGE_CHECK_INTERVAL = 5000;

export default function ProductivitySyncBridge() {

  const {
    user,
    loading,
  } = useAuth();

  const {
    initialized,
    isOnline,
    isActive,
  } = useAppLifecycle();

  const ownerId = String(

    user?._id ||

    user?.id ||

    ""
  );

  useEffect(() => {

    if (
      loading ||
      !ownerId
    ) {
      return;
    }

    let cancelled = false;

    const initialize = async () => {

      await schedulePeriodicProductivitySync(
        ownerId
      );

      if (cancelled) {
        return;
      }

      await scheduleProductivitySync(
        ownerId
      );
    };

    void initialize();

    return () => {

      cancelled = true;
    };

  }, [
    ownerId,
    loading,
  ]);


  useEffect(() => {

    if (
      loading ||
      !ownerId ||
      !initialized ||
      !isOnline ||
      !isActive
    ) {
      return;
    }

    void scheduleProductivitySync(
      ownerId
    );

  }, [
    ownerId,
    loading,
    initialized,
    isOnline,
    isActive,
  ]);


  useEffect(() => {

    if (
      loading ||
      !ownerId ||
      !initialized ||
      !isActive
    ) {
      return;
    }

    let disposed = false;
    let listenerHandle = null;
    let refreshTimer = null;
    let lastChangeId = null;
    let markerCheckRunning = false;

    const sessionToken =
      getAuthToken();


    const isCurrentSession = () => {

      if (
        disposed ||
        !sessionToken
      ) {
        return false;
      }

      const session =
        getCachedSession();

      return (

        session?.userId === ownerId &&

        getAuthToken() === sessionToken
      );
    };


    const queueRefresh = () => {

      if (!isCurrentSession()) {
        return;
      }

      if (refreshTimer !== null) {
        return;
      }


      refreshTimer = setTimeout(() => {

        refreshTimer = null;

        if (!isCurrentSession()) {
          return;
        }


        window.dispatchEvent(

          new CustomEvent(

            PRODUCTIVITY_CHANGE_EVENT,

            {
              detail: {
                ownerId,
              },
            }
          )
        );


        console.info(

          "[ProductivitySync] Native SQLite refresh dispatched"
        );

      }, UI_REFRESH_DELAY);
    };


    const handleChange = (event) => {

      if (
        !isCurrentSession() ||

        event?.ownerId !== ownerId ||

        typeof event.changeId !== "string"
      ) {
        return;
      }


      if (
        lastChangeId === event.changeId
      ) {
        return;
      }


      lastChangeId =
        event.changeId;


      queueRefresh();
    };


    const checkPersistentChange =
      async () => {

        if (
          !isCurrentSession() ||
          markerCheckRunning
        ) {
          return;
        }

        markerCheckRunning = true;

        try {

          const event =
            await getProductivityChange(
              ownerId
            );

          if (event) {

            handleChange(event);
          }

        } finally {

          markerCheckRunning = false;
        }
      };


    const initializeEvents = async () => {

      try {

        const handle =
          await subscribeProductivityChanges(
            handleChange
          );


        if (disposed) {

          await handle?.remove();

          return;
        }


        listenerHandle = handle;


        console.info(

          "[ProductivitySync] Native change listener attached"
        );

      } catch (error) {

        console.warn(

          "[ProductivitySync] Native listener unavailable:",

          error?.name || "Error"
        );
      }


      if (!disposed) {

        await checkPersistentChange();
      }
    };


    const handleResume = () => {

      queueRefresh();

      void checkPersistentChange();
    };


    window.addEventListener(

      "taskflow:android-resume",

      handleResume
    );


    queueRefresh();

    void initializeEvents();


    const intervalId = setInterval(

      () => {

        void checkPersistentChange();
      },

      CHANGE_CHECK_INTERVAL
    );



    return () => {

      disposed = true;


      if (refreshTimer !== null) {

        clearTimeout(refreshTimer);
      }


      clearInterval(intervalId);

      window.removeEventListener(

        "taskflow:android-resume",

        handleResume
      );


      if (listenerHandle) {

        void listenerHandle
          .remove()
          .catch(() => {});
      }
    };

  }, [
    ownerId,
    loading,
    initialized,
    isActive,
  ]);


  return null;
}
