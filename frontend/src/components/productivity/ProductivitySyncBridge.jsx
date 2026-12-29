import { useEffect } from "react";

import {
  useAuth,
} from "../../context/AuthContext";

import useAppLifecycle
  from "../../hooks/useAppLifecycle";

import {
  scheduleProductivitySync,
  schedulePeriodicProductivitySync,
} from "../../services/productivityBackgroundSync";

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

  return null;
}
