import "./index.css";

import React from "react";
import ReactDOM from "react-dom/client";
import { RouterProvider } from "react-router/dom";
import { setupDevInvoke } from "tauri-plugin-dev-invoke-api";

import { router } from "@/app/router";
import { ThemeProvider } from "@/components/theme-provider";

if (import.meta.env.DEV) {
  await setupDevInvoke();
}

// eslint-disable-next-line @typescript-eslint/no-non-null-assertion
const root = document.getElementById("root")!;

ReactDOM.createRoot(root).render(
  <React.StrictMode>
    <ThemeProvider>
      <RouterProvider router={router} />
    </ThemeProvider>
  </React.StrictMode>,
);
