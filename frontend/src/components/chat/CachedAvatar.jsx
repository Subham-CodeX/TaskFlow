import {
  useEffect,
  useState,
} from "react";

import {
  FaUserCircle,
} from "react-icons/fa";

import {
  getCachedProfileImageUrl,
} from "../../services/profileImageCache";

import useUserPresence from
  "../../hooks/useUserPresence";


export default function CachedAvatar({
  user,
  className = "",
  showPresence = false,
}) {
  const [source, setSource] =
    useState("");

  const localImage =
    user?.localProfileImage || "";

  const remoteImage =
    user?.profileImage || "";

  const userId =
    user?._id ||
    user?.id ||
    null;

  const {
    online,
  } = useUserPresence(
    showPresence ? userId : null
  );

  useEffect(() => {
    let cancelled = false;

    setSource("");

    const resolveImage = async () => {
      const localUrl =
        await getCachedProfileImageUrl(
          localImage
        );

      if (!cancelled) {
        setSource(
          localUrl || remoteImage
        );
      }
    };

    resolveImage();

    return () => {
      cancelled = true;
    };

  }, [
    userId,
    localImage,
    remoteImage,
  ]);

  return (
    <div
      className={
        `cached-avatar ${className}`
      }
    >
      <div className="cached-avatar-image">

        {source ? (
          <img
            src={source}

            alt={user?.name || "User"}

            draggable={false}

            onError={() => {
              if (
                remoteImage &&
                source !== remoteImage
              ) {
                setSource(remoteImage);
              } else {
                setSource("");
              }
            }}
          />
        ) : (
          <FaUserCircle />
        )}

      </div>

      {showPresence && online && (
        <span
          className="user-presence-dot"

          title="Online"

          aria-label="Online"

          role="img"
        />
      )}

    </div>
  );
}
