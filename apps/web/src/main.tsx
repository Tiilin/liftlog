import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import { App } from "./App";
import { listenForInstallPrompt } from "./install";
import "./index.css";

// Chrome fires beforeinstallprompt early, often before Settings is ever opened.
listenForInstallPrompt();

createRoot(document.getElementById("root")!).render(
  <StrictMode>
    <App />
  </StrictMode>,
);
