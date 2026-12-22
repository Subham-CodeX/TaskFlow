import CachedAvatar from "./CachedAvatar";

export default function ConnectionUserCard({

  user,

  children,

}) {

  return (

    <div
      className="
        connection-user-card
      "
    >

      {/* USER IMAGE */}

      <CachedAvatar
        user={user}
        className="connection-user-avatar"
      />


      {/* USER INFO */}

      <div
        className="
          connection-user-info
        "
      >

        <h3>

          {
            user.name
          }

        </h3>


        {
          user.role &&
          (

            <p
              className="
                connection-user-role
              "
            >

              {
                user.role
              }

            </p>

          )
        }


        {
          user.bio &&
          (

            <p
              className="
                connection-user-bio
              "
            >

              {
                user.bio
              }

            </p>

          )
        }

      </div>


      {/* ACTIONS */}

      <div
        className="
          connection-user-actions
        "
      >

        {
          children
        }

      </div>

    </div>

  );

}