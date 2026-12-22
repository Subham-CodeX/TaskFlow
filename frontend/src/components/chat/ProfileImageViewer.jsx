import {
  useEffect,
} from "react";

import {
  FaTimes,
} from "react-icons/fa";

import CachedAvatar from
  "./CachedAvatar";

export default function ProfileImageViewer({
  user,
  onClose,
}) {
  useEffect(() => {
    const handleKey = (event) => {
      if (event.key === "Escape") {
        onClose?.();
      }
    };

    window.addEventListener(
      "keydown",
      handleKey
    );

    return () => {
      window.removeEventListener(
        "keydown",
        handleKey
      );
    };

  }, [onClose]);

  return (
    <div
      className="profile-image-viewer"
      role="dialog"
      aria-modal="true"
      aria-label="Profile picture"
      onClick={onClose}
    >
      <header className="profile-viewer-header">
        <h3>{user?.name}</h3>

        <button
          type="button"
          onClick={(event) => {
            event.stopPropagation();
            onClose?.();
          }}
          aria-label="Close picture"
        >
          <FaTimes />
        </button>
      </header>

      <div
        className="profile-viewer-content"
        onClick={(event) =>
          event.stopPropagation()
        }
      >
        <CachedAvatar
          user={user}
          className="profile-full-image"
        />
      </div>
    </div>
  );
}
