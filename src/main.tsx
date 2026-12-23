import React from "react";
import ReactDOM from "react-dom/client";
import { BrowserRouter } from "react-router-dom";
import { Analytics } from "@vercel/analytics/react";

import App from "./App";
import ErrorBoundary from "@/components/ErrorBoundary";
// Imported here, not in globals.css, so Vite bundles the font files in production
import "@fontsource/geist-sans/latin.css";
import "@fontsource/geist-mono/latin.css";
import "@fontsource/pt-serif/400.css";
import "@fontsource/pt-serif/700.css";
import "@fontsource/lobster-two/400.css";
import "@fontsource/lobster-two/700.css";
import "../app/globals.css";

// After a new deploy, old page files disappear; reload once to fetch the new ones
window.addEventListener("vite:preloadError", () => {
  try {
    if (sessionStorage.getItem("reloaded-for-update")) return;
    sessionStorage.setItem("reloaded-for-update", "1");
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

