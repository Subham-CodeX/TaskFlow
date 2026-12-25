import {
  useEffect,
} from "react";

import {
  Capacitor,
} from "@capacitor/core";

import {
  useAuth,
} from "../../context/AuthContext";

import {
  startChatSync,
} from "../../services/chatSyncManager";

import {
  startPresence,
} from "../../services/presenceManager";

import {
  startPushNotifications,
} from "../../services/pushNotificationManager";

import {
  scheduleBackgroundSync,
  schedulePeriodicBackgroundSync,
} from "../../services/backgroundSync";

import {
  getCachedSession,
} from "../../services/sessionStorage";


export default function ChatSyncBridge() {

  const {
    user,
    loading,
  } = useAuth();

  const ownerId =
    user?._id ??
    user?.id ??
    null;

  const isAndroid =
    Capacitor.isNativePlatform() &&
    Capacitor.getPlatform() === "android";


  useEffect(() => {

    if (
      !isAndroid ||
      loading ||
      !ownerId
    ) {
      return;
    }

    const stop =
      startChatSync(
        String(ownerId)
      );

    return () => {
      stop();
    };

  }, [isAndroid, ownerId, loading]);


  useEffect(() => {

    if (
      !isAndroid ||
      loading ||
      !ownerId
    ) {
      return;
    }

    const stop =
      startPresence(
        String(ownerId)
      );

    return () => {
      stop();
    };

  }, [isAndroid, ownerId, loading]);


  useEffect(() => {

    if (
      !isAndroid ||
      loading ||
      !ownerId
    ) {
      return;
    }

    const stop =
      startPushNotifications(
        String(ownerId)
      );

    return () => {
      stop();
    };

  }, [isAndroid, ownerId, loading]);


  
useEffect(() => {

  if (
    !isAndroid ||
    loading ||
    !ownerId
  ) {
    return;
  }

  const session =
    getCachedSession();

  if (
    String(session?.userId) !==
      String(ownerId)
  ) {
    return;
  }

  const accountId =
    String(ownerId);


  void schedulePeriodicBackgroundSync(
    accountId
  );


  void scheduleBackgroundSync(
    accountId
  );

  }, [isAndroid, ownerId, loading]);

  return null;

}
