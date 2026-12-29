import React from "react";
import ReactDOM from "react-dom/client";
import { BrowserRouter } from "react-router-dom";
import { Analytics } from "@vercel/analytics/react";

import App from "./App";
import ErrorBoundary from "@/components/ErrorBoundary";
import "../app/globals.css";

// After a new deploy, old page files disappear; reload to fetch the new ones,
// but not twice in a minute, in case the file is really missing
window.addEventListener("vite:preloadError", () => {
  try {
    if (Date.now() - Number(sessionStorage.getItem("reloaded-for-update")) < 60_000) return;
    sessionStorage.setItem("reloaded-for-update", String(Date.now()));
  } catch {}
  window.location.reload();
});

ReactDOM.createRoot(document.getElementById("root")!).render(
  <React.StrictMode>
    <BrowserRouter>
      <ErrorBoundary>
        <App />
      </ErrorBoundary>
      <Analytics />
    </BrowserRouter>
  </React.StrictMode>
);

