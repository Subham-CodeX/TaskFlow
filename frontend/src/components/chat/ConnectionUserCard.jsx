import CachedAvatar from
  "./CachedAvatar";

import useUserPresence from
  "../../hooks/useUserPresence";


export default function ConnectionUserCard({
  user,
  children,
  showPresence = false,
}) {
  const userId =
    user?._id ||
    user?.id ||
    null;

  const {
    online,
    available,
    label,
  } = useUserPresence(
    showPresence ? userId : null
  );


  return (
    <div className="connection-user-card">

      {/* USER IMAGE */}

      <CachedAvatar
        user={user}

        className="connection-user-avatar"

        showPresence={showPresence}
      />


      {/* USER INFO */}

      <div className="connection-user-info">

        <h3>
          {user.name}
        </h3>

        {showPresence && available && (
          <p
            className={
              online
                ? "user-presence-text online"
                : "user-presence-text offline"
            }
          >
            {label}
          </p>
        )}


        {user.role && (
          <p className="connection-user-role">
            {user.role}
          </p>
        )}


        {user.bio && (
          <p className="connection-user-bio">
            {user.bio}
          </p>
        )}

      </div>

      <div className="connection-user-actions">
        {children}
      </div>

    </div>
  );
}
