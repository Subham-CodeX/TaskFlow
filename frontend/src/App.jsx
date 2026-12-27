import {
  BrowserRouter,
  Routes,
  Route,
  Navigate,
} from "react-router-dom";

import {
  WorkspaceProvider,
  Layout,
  Tasks,
  Notes,
  Templates,
  Analytics,
  ChatPage,
  NotificationNavigationBridge,
} from "@taskflow/workspace";

import {
  workspaceEnabled,
} from "./platform/workspaceConfig";


import Login from "./pages/Login";

import Register from "./pages/Register";

import VerifyEmail from "./pages/VerifyEmail";

import ForgotPassword from "./pages/ForgotPassword";

import ResetPassword from "./pages/ResetPassword";

import Profile from "./pages/Profile";

import CompleteProfile from "./pages/CompleteProfile";

import ChangePassword from "./pages/ChangePassword";

import ProtectedRoute from "./components/ProtectedRoute";

import {
  AuthProvider,
  useAuth,
} from "./context/AuthContext";


function AccountHome() {
  const { user } = useAuth();

  return (
    <Navigate
      to={
        user?.profileComplete === false
          ? "/profile/complete"
          : "/profile"
      }
      replace
    />
  );
}


function App() {
  return (
    <AuthProvider>

      <WorkspaceProvider>

        <BrowserRouter>

          {workspaceEnabled && (
            <NotificationNavigationBridge />
          )}

          <Routes>

            <Route
              path="/login"
              element={<Login />}
            />

            <Route
              path="/register"
              element={<Register />}
            />

            <Route
              path="/verify-email"
              element={<VerifyEmail />}
            />

            <Route
              path="/forgot-password"
              element={<ForgotPassword />}
            />

            <Route
              path="/reset-password"
              element={<ResetPassword />}
            />


            <Route
              element={<ProtectedRoute />}
            >


              <Route
                path="/profile"
                element={<Profile />}
              />

              <Route
                path="/profile/complete"
                element={<CompleteProfile />}
              />

              <Route
                path="/profile/edit"
                element={
                  <CompleteProfile editMode />
                }
              />

              <Route
                path="/profile/change-password"
                element={<ChangePassword />}
              />


              {workspaceEnabled ? (
                <Route element={<Layout />}>

                  <Route
                    path="/"
                    element={<Tasks />}
                  />

                  <Route
                    path="/chat"
                    element={<ChatPage />}
                  />

                  <Route
                    path="/notes"
                    element={<Notes />}
                  />

                  <Route
                    path="/templates"
                    element={<Templates />}
                  />

                  <Route
                    path="/analytics"
                    element={<Analytics />}
                  />

                </Route>
              ) : (
                <Route
                  path="/"
                  element={<AccountHome />}
                />
              )}

            </Route>


            <Route
              path="*"
              element={
                <Navigate
                  to="/"
                  replace
                />
              }
            />

          </Routes>

        </BrowserRouter>

      </WorkspaceProvider>

    </AuthProvider>
  );
}

export default App;
