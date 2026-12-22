import {
  useSyncExternalStore,
} from "react";

import {
  useAuth,
} from "../context/AuthContext";

import {
  getPresenceSnapshot,
  subscribePresence,
} from "../services/presenceManager";

export default function useUserPresence(
  userId
) {
  const {
    user,
    isOnline,
    isActive,
  } = useAuth();

  const presence = useSyncExternalStore(
    subscribePresence,
    getPresenceSnapshot,
    getPresenceSnapshot
  );

  const ownerId = String(
    user?._id ||
    user?.id ||
    ""
  );

  const targetId = String(
    userId || ""
  );

  const available = Boolean(
    ownerId &&
    targetId &&
    isOnline &&
    isActive &&
    presence.available &&
    presence.ownerId === ownerId &&
    Object.prototype.hasOwnProperty.call(
      presence.users,
      targetId
    )
  );

  const online = Boolean(
    available &&
    presence.users[targetId] === true
  );

  return {
    online,

    available,

    status: !available
      ? "unknown"
      : online
        ? "online"
        : "offline",

    label: !available
      ? "Status unavailable"
      : online
        ? "Online"
        : "Offline",
  };
}
