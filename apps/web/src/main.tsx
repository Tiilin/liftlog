import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import { App } from "./App";
import { listenForInstallPrompt } from "./install";
import { watchScreenGap } from "./screen-gap";
import "./index.css";

// Chrome fires beforeinstallprompt early, often before Settings is ever opened.
listenForInstallPrompt();
// iOS Home Screen app: keep bottom bars at the real bottom of the screen (see screen-gap.ts).
watchScreenGap();

createRoot(document.getElementById("root")!).render(
  <StrictMode>
    <App />
  </StrictMode>,
);
