import {
  useEffect,
} from "react";

import {
  useNavigate,
} from "react-router-dom";

import {
  useAuth,
} from "../../context/AuthContext";

import {
  getPendingNotificationTap,
  clearPendingNotificationTap,
  subscribeNotificationTap,
} from "../../services/pushNotificationManager";

export default function NotificationNavigationBridge() {
  const {
    user,
    loading,
  } = useAuth();

  const navigate = useNavigate();

  const ownerId = String(
    user?._id || user?.id || ""
  );

  useEffect(() => {
    if (loading || !ownerId) {
      return;
    }

    let cancelled = false;

    const openNotification = async () => {
      const pending =
        await getPendingNotificationTap();

      if (
        cancelled ||
        !pending
      ) {
        return;
      }

      if (
        pending.receiverId !== ownerId ||
        Date.now() - pending.createdAt >
          24 * 60 * 60 * 1000
      ) {
        await clearPendingNotificationTap();

        return;
      }

      await clearPendingNotificationTap();

      if (cancelled) return;

      navigate(
        `/chat?contact=${encodeURIComponent(
          pending.senderId
        )}`
      );
    };

    const unsubscribe =
      subscribeNotificationTap(() => {
        openNotification().catch(() => {});
      });

    openNotification().catch(() => {});

    return () => {
      cancelled = true;
      unsubscribe();
    };

  }, [ownerId, loading, navigate]);

  return null;
}
