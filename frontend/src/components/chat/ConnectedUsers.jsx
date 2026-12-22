import {
  useState,
} from "react";

import {
  FaComments,
  FaBan,
  FaWifi,
  FaUser,
} from "react-icons/fa";

import {
  blockUser,
} from "../../services/connectionApi";

import {
  removeCachedContact,
  syncConnectedContacts,
} from "../../services/contactSync";

import useConnectedUsers from
  "../../hooks/useConnectedUsers";

import ConnectionUserCard from
  "./ConnectionUserCard";

export default function ConnectedUsers({
  onOpenChat,
  onOpenProfile,
}) {
  const {
    ownerId,
    users,
    loading,
    error,
    isOnline,
  } = useConnectedUsers();

  const [query, setQuery] =
    useState("");

  const [actionLoading, setActionLoading] =
    useState(null);

  const filteredUsers = users.filter(
    (item) =>
      item.user.name
        .toLowerCase()
        .includes(
          query.trim().toLowerCase()
        )
  );

  const handleBlock = async (user) => {
    if (!isOnline) return;

    const confirmed = window.confirm(
      `Block ${user.name}?`
    );

    if (!confirmed) return;

    try {
      setActionLoading(user._id);

      await blockUser(user._id);

      await removeCachedContact(
        ownerId,
        user._id
      );

      await syncConnectedContacts(
        ownerId
      ).catch(() => {});

    } catch (error) {
      alert(
        error.response?.data?.message ||
        "Failed to block user"
      );

    } finally {
      setActionLoading(null);
    }
  };

  if (loading) {
    return (
      <div className="chat-loading">
        Loading connected users...
      </div>
    );
  }

  return (
    <div className="chat-section">

      <div className="chat-section-header">
        <div>
          <h2>Connected Users</h2>

          <p>
            {users.length} saved contacts
          </p>
        </div>
      </div>

      {!isOnline && (
        <div className="chat-offline-banner">
          <FaWifi />

          <span>
            Offline mode — you can open
            saved chats and queue messages.
          </span>
        </div>
      )}

      {error && isOnline && (
        <p className="chat-cache-notice">
          {error}
        </p>
      )}

      <input
        className="chat-contact-search"
        type="search"
        placeholder="Search connected users..."
        value={query}
        onChange={(event) =>
          setQuery(event.target.value)
        }
      />

      {filteredUsers.length === 0 ? (
        <div className="chat-empty-state">
          {query
            ? "No matching contacts."
            : isOnline
              ? "You have no saved connections."
              : "No cached contacts. Connect to the internet to synchronize your contacts first."}
        </div>
      ) : (
        <div className="connection-users-list">

          {filteredUsers.map((item) => (
            <ConnectionUserCard
              key={item.user._id}
              user={item.user}
              showPresence={true}
            >

              <button
                type="button"
                className="chat-user-btn"
                onClick={() =>
                  onOpenChat?.(item.user)
                }
              >
                <FaComments />
                Chat
              </button>

              <button
                type="button"
                className="chat-user-btn"
                onClick={() =>
                  onOpenProfile?.(item.user)
                }
              >
                <FaUser />
                Profile
              </button>

              <button
                type="button"
                className="block-btn"
                disabled={
                  !isOnline ||
                  actionLoading ===
                    item.user._id
                }
                onClick={() =>
                  handleBlock(item.user)
                }
              >
                <FaBan />

                {actionLoading ===
                item.user._id
                  ? "Blocking..."
                  : "Block"}
              </button>

            </ConnectionUserCard>
          ))}

        </div>
      )}

    </div>
  );
}
