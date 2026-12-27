import {
  useEffect,
} from "react";

import {
  BrowserRouter,
  Routes,
  Route,
  Navigate,
} from "react-router-dom";

import Layout from "./components/Layout";

import Tasks from "./pages/Tasks";
import { ChatPage, chatEnabled, ChatSyncBridge, NotificationNavigationBridge,} from "@taskflow/chat";
import Analytics from "./pages/Analytics";
import Templates from "./pages/Templates";
import {
  TaskProvider,
} from "./context/TaskContext";

import {
  NotesProvider,
} from "./context/NotesContext";
import Notes from "./pages/Notes";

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
} from "./context/AuthContext";

import {
  requestNotificationPermission,
} from "./services/notificationService";

function App() {

  useEffect(() => {
    requestNotificationPermission();
  }, []);

  return (
    <AuthProvider>
       <TaskProvider>
        <NotesProvider>
        {chatEnabled && <ChatSyncBridge />}
      <BrowserRouter>

        {chatEnabled && (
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
            element={
              <ForgotPassword />
            }
          />

          <Route
            path="/reset-password"
            element={
              <ResetPassword />
            }
          />

          <Route
            element={
              <ProtectedRoute />
            }
          >

            {/* Profile */}
            <Route
              path="/profile"
              element={
                <Profile />
              }
            />

            <Route
              path="/profile/complete"
              element={
                <CompleteProfile />
              }
            />

            <Route
              path="/profile/edit"
              element={
                <CompleteProfile
                  editMode
                />
              }
            />

            <Route
              path="/profile/change-password"
              element={
                <ChangePassword />
              }
            />

            {/* Main Application */}

            <Route
              element={<Layout />}
            >

              <Route
                path="/"
                element={<Tasks />}
              />

              {chatEnabled && (
                <Route path="/chat" element={<ChatPage />} />
              )}

              <Route
                path="/analytics"
                element={
                  <Analytics />
                }
              />

              <Route
                path="/templates"
                element={
                  <Templates />
                }
              />

              <Route
                path="/notes"
                element={
                  <Notes />
                }
              />

            </Route>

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
      </NotesProvider>
       </TaskProvider>
    </AuthProvider>
  );
}

export default App;