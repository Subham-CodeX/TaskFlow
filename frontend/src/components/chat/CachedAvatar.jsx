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

export default function CachedAvatar({
  user,
  className = "",
}) {
  const [source, setSource] =
    useState("");

  const localImage =
    user?.localProfileImage || "";

  const remoteImage =
    user?.profileImage || "";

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
    user?._id,
    localImage,
    remoteImage,
  ]);

  return (
    <div
      className={
        `cached-avatar ${className}`
      }
    >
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
  );
}
