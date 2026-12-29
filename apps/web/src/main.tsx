import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import { App } from "./App";
import { watchForUpdates } from "./data/app-update";
import { DialogHost } from "./dialog";
import { listenForInstallPrompt } from "./install";
import { keepPagesScrollable } from "./ios-viewport";
import { swipeBack } from "./swipe-back";
import "./index.css";

// Chrome fires beforeinstallprompt early, often before Settings is ever opened.
listenForInstallPrompt();
// iOS Home Screen app: short pages make iOS lift the tab bar (see ios-viewport.ts).
keepPagesScrollable();
watchForUpdates();
swipeBack();

createRoot(document.getElementById("root")!).render(
  <StrictMode>
    <App />
    <DialogHost />
  </StrictMode>,
);
