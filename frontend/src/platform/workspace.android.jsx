import { useEffect } from "react";

import {
  TaskProvider,
} from "../context/TaskContext";

import {
  NotesProvider,
} from "../context/NotesContext";

import {
  TemplateProvider,
} from "../context/TemplateContext";

import {
  ChatSyncBridge,
} from "@taskflow/chat";

import {
  workspaceEnabled,
} from "./workspaceConfig";

import {
  requestNotificationPermission,
} from "../services/notificationService";

import ProductivitySyncBridge
  from "../components/productivity/ProductivitySyncBridge";

export {
  default as Layout,
} from "../components/Layout";

export {
  default as Tasks,
} from "../pages/Tasks";

export {
  default as Notes,
} from "../pages/Notes";

export {
  default as Templates,
} from "../pages/Templates";

export {
  default as Analytics,
} from "../pages/Analytics";

export {
  ChatPage,
  NotificationNavigationBridge,
} from "@taskflow/chat";


export function WorkspaceProvider({
  children,
}) {
  useEffect(() => {
    if (!workspaceEnabled) {
      return;
    }

    requestNotificationPermission()
      .catch(() => {
        console.warn(
          "[TaskFlow] Notification permission unavailable"
        );
      });

  }, []);

  if (!workspaceEnabled) {
    return children;
  }

  return (
    <TaskProvider>
      <NotesProvider>
        <TemplateProvider>

          <ChatSyncBridge />
          <ProductivitySyncBridge />

          {children}

        </TemplateProvider>
      </NotesProvider>
    </TaskProvider>
  );
}
