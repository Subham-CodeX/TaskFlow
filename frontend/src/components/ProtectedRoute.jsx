
import {
  Navigate,
  Outlet,
} from "react-router-dom";

import {
  useAuth,
} from "../context/AuthContext";

export default function ProtectedRoute() {
  const {
    user,
    loading,
    isOnline,
    sessionStatus,
    retrySession,
  } = useAuth();

  if (loading) {
    return (
      <div className="min-h-screen flex flex-col items-center justify-center gap-4">

        <div className="w-10 h-10 border-4 border-gray-300 border-t-blue-600 rounded-full animate-spin" />

        <h2 className="text-lg font-semibold">
          Loading TaskFlow...
        </h2>

        <p className="text-sm text-gray-500">
          Restoring your workspace
        </p>

      </div>
    );
  }

  if (!user && sessionStatus === "unavailable") {
    return (
      <div className="min-h-screen flex flex-col items-center justify-center gap-4 p-6 text-center">

        <h2 className="text-xl font-semibold">
          Unable to restore your session
        </h2>

        <p className="text-sm text-gray-500">
          Connect to the internet to verify
          your TaskFlow account.
        </p>

        <button
          disabled={!isOnline}
          onClick={retrySession}
          className="px-5 py-2 rounded-lg bg-blue-600 text-white disabled:opacity-50"
        >
          Try again
        </button>

      </div>
    );
  }


  if (!user) {
    return (
      <Navigate
        to="/login"
        replace
      />
    );
  }

  return <Outlet />;
}
