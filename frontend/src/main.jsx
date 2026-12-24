import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import { Toaster } from "react-hot-toast";
import { registerSW } from "@taskflow/pwa";
import "./index.css";
import App from "./App.jsx";
import { TaskProvider } from "./context/TaskContext";
import { TemplateProvider } from "./context/TemplateContext";
import { NotesProvider } from "./context/NotesContext";

import {
  scheduleBackgroundSync,
} from "./services/backgroundSync";

// Temporary Stage 6A WorkManager test.

if (import.meta.env.MODE === "android") {

  window.taskflowTestBackgroundSync =
    scheduleBackgroundSync;

}

console.warn(
  "[TASKFLOW BUILD] OFFLINE-AUTH-V3"
);


async function bootstrapTaskFlow() {
  try {
    const reloading = await registerSW({
      immediate: true,
    });

    // Stop mounting React if cache migration
    // requires an application reload.

    if (reloading === true) {
      return;
    }
  } catch (error) {
    console.error(
      "[TaskFlow] Startup preparation failed:",
      error
    );
  }


  createRoot(
    document.getElementById("root")
  ).render(
    <StrictMode>
      <TaskProvider>
        <TemplateProvider>
          <NotesProvider>

            <App />

            <Toaster
              position="top-right"
              reverseOrder={false}
            />

          </NotesProvider>
        </TemplateProvider>
      </TaskProvider>
    </StrictMode>
  );
}


bootstrapTaskFlow();