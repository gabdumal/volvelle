import "./index.css";

import React from "react";
import ReactDOM from "react-dom/client";
import { RouterProvider } from "react-router/dom";
import { setupDevInvoke } from "tauri-plugin-dev-invoke-api";

import { AppProviders } from "@/app/providers";
import { router } from "@/app/router";
import { ThemeProvider } from "@/components/theme-provider";
import { Toaster } from "@/components/ui/toast";

if (import.meta.env.DEV) {
  await setupDevInvoke();
}

// eslint-disable-next-line @typescript-eslint/no-non-null-assertion
const root = document.getElementById("root")!;

ReactDOM.createRoot(root).render(
  <React.StrictMode>
    <AppProviders>
      <ThemeProvider>
        <RouterProvider router={router} useTransitions />
        <Toaster />
      </ThemeProvider>
    </AppProviders>
  </React.StrictMode>,
);
