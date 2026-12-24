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


export default function ChatSyncBridge() {
  const {
    user,
    loading,
  } = useAuth();

  const ownerId =
    user?._id ??
    user?.id ??
    null;

  useEffect(() => {
    const isAndroid =
      Capacitor.isNativePlatform() &&
      Capacitor.getPlatform() === "android";

    if (
      !isAndroid ||
      loading ||
      !ownerId
    ) {
      return;
    }

    const stop = startChatSync(
      String(ownerId)
    );

    return () => {
      stop();
    };

  }, [ownerId, loading]);

  useEffect(() => {
    const isAndroid =
      Capacitor.isNativePlatform() &&
      Capacitor.getPlatform() === "android";

    if (
      !isAndroid ||
      loading ||
      !ownerId
    ) {
      return;
    }

    const stop = startPresence(
      String(ownerId)
    );

    return () => {
      stop();
    };

  }, [ownerId, loading]);


useEffect(() => {
  const isAndroid =
    Capacitor.isNativePlatform() &&
    Capacitor.getPlatform() === "android";

  if (
    !isAndroid ||
    loading ||
    !ownerId
  ) {
    return;
  }

  const stop = startPushNotifications(
    String(ownerId)
  );

  return () => {
    stop();
  };

}, [ownerId, loading]);


  return null;
}
