import {
  useState,
} from "react";

import {
  FaArrowLeft,
  FaComments,
  FaImage,
} from "react-icons/fa";

import CachedAvatar from
  "./CachedAvatar";

import ProfileImageViewer from
  "./ProfileImageViewer";

import useUserPresence from
  "../../hooks/useUserPresence";

export default function ChatUserProfile({
  user,
  onBack,
  onOpenChat,
  isOnline,
}) {
  const [showImage, setShowImage] =
    useState(false);
  
  const {
    online: contactOnline,

    available: presenceAvailable,

    label: presenceLabel,
  } = useUserPresence(
    user?._id || user?.id
  );

  if (!user) return null;

  return (
    <section className="chat-profile-screen">

      <header className="chat-profile-header">
        <button
          type="button"
          onClick={onBack}
          aria-label="Back"
        >
          <FaArrowLeft />
        </button>

        <h3>Contact info</h3>
      </header>

      <div className="chat-profile-body">

        <div className="chat-profile-identity">

          <button
            type="button"
            className="chat-profile-photo-button"
            onClick={() =>
              setShowImage(true)
            }
            aria-label="View profile picture"
          >
            <CachedAvatar
              user={user}
              className="chat-profile-avatar"
              showPresence={true}
            />
          </button>

          
          <h2>{user.name}</h2>

          <p
            className={
              contactOnline
                ? "user-presence-text online"
                : "user-presence-text offline"
            }
          >
            {presenceAvailable
              ? presenceLabel
              : "Status unavailable"}
          </p>

          <p>Connected user</p>


          {!isOnline && (
            <span className="cached-profile-label">
              Saved offline profile
            </span>
          )}

        </div>

        <div className="chat-profile-actions">

          <button
            type="button"
            onClick={() =>
              onOpenChat?.(user)
            }
          >
            <FaComments />
            <span>Message</span>
          </button>

          <button
            type="button"
            onClick={() =>
              setShowImage(true)
            }
          >
            <FaImage />
            <span>Photo</span>
          </button>

        </div>

        <div className="chat-profile-details">

          <div className="chat-profile-field">
            <span>About</span>

            <p>
              {user.bio ||
                "No bio available"}
            </p>
          </div>

          <div className="chat-profile-field">
            <span>Role</span>

            <p>
              {user.role ||
                "Not specified"}
            </p>
          </div>

        </div>

      </div>

      {showImage && (
        <ProfileImageViewer
          user={user}
          onClose={() =>
            setShowImage(false)
          }
        />
      )}

    </section>
  );
}
