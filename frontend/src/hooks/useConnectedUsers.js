import {
  useEffect,
  useState,
} from "react";

import {
  useAuth,
} from "../context/AuthContext";

import {
  loadCachedContacts,
  syncConnectedContacts,
  subscribeContactUpdates,
} from "../services/contactSync";

export default function useConnectedUsers() {
  const {
    user,
    isOnline,
  } = useAuth();

  const ownerId = String(
    user?._id || user?.id || ""
  );

  const [state, setState] = useState({
    ownerId: "",
    users: [],
    loading: true,
    error: "",
  });

  useEffect(() => {
    let cancelled = false;

    if (!ownerId) {
      return;
    }

    const update = (values) => {
      if (!cancelled) {
        setState((current) => ({
          ...current,
          ownerId,
          ...values,
        }));
      }
    };

    const loadLocal = async () => {
      try {
        const contacts =
          await loadCachedContacts(
            ownerId
          );

        update({
          users: contacts,
          loading: false,
        });

      } catch {
        update({
          loading: false,
          error:
            "Unable to load cached contacts",
        });
      }
    };

    const refresh = async () => {
      await loadLocal();

      if (
        cancelled ||
        !isOnline
      ) {
        return;
      }

      try {
        await syncConnectedContacts(
          ownerId
        );

        await loadLocal();

        update({
          error: "",
        });

      } catch {
        update({
          error:
            "Showing saved contacts. Unable to refresh.",
        });
      }
    };

    const unsubscribe =
      subscribeContactUpdates(
        (updatedOwnerId) => {
          if (
            updatedOwnerId === ownerId
          ) {
            loadLocal();
          }
        }
      );

    refresh();

    return () => {
      cancelled = true;
      unsubscribe();
    };

  }, [ownerId, isOnline]);

  const sameOwner =
    state.ownerId === ownerId;

  return {
    ownerId,

    users:
      sameOwner ? state.users : [],

    loading:
      !sameOwner || state.loading,

    error:
      sameOwner ? state.error : "",

    isOnline,
  };
}
