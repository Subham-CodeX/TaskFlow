import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import { Toaster } from "react-hot-toast";
import { registerSW } from "@taskflow/pwa";
import "./index.css";
import App from "./App.jsx";

console.info(
  "[TASKFLOW BUILD] ANDROID-FIRST-V1"
);

async function bootstrapTaskFlow() {
  try {
    const reloading = await registerSW({
      immediate: true,
    });

    if (reloading === true) {
      return;
    }

  } catch (error) {
    console.error(
      "[TaskFlow] Startup preparation failed:",
      error?.message
    );
  }

  createRoot(
    document.getElementById("root")
  ).render(
    <StrictMode>

      <App />

      <Toaster
        position="top-right"
        reverseOrder={false}
      />

    </StrictMode>
  );
}

bootstrapTaskFlow();
