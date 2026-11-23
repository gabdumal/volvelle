import "@/app/styles/index.css";

import { QueryErrorResetBoundary } from "@tanstack/react-query";
import { RouterProvider } from "@tanstack/react-router";
import { StrictMode } from "react";
import ReactDOM from "react-dom/client";
import { setupDevInvoke } from "tauri-plugin-dev-invoke-api";

import { QueryProvider } from "@/app/providers/query-provider";
import { router } from "@/app/router/router";
import { ThemeProvider } from "@/shared/components/theme-provider";
import { Toaster } from "@/shared/components/ui/toast";

const mountApplication = async () => {
  if (import.meta.env.DEV) {
    await setupDevInvoke();
  }

  const rootElement = document.getElementById("root");
  if (!rootElement) {
    throw new Error("The root element was not found.");
  }

  ReactDOM.createRoot(rootElement).render(
    <StrictMode>
      <QueryProvider>
        <ThemeProvider>
          <QueryErrorResetBoundary>
            <RouterProvider router={router} />
          </QueryErrorResetBoundary>
          <Toaster />
        </ThemeProvider>
      </QueryProvider>
    </StrictMode>,
  );
};

await mountApplication();
