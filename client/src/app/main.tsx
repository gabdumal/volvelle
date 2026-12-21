import "@/app/styles/index.css";

import { QueryClientProvider, QueryErrorResetBoundary } from "@tanstack/react-query";
import { RouterProvider } from "@tanstack/react-router";
import { isTauri } from "@tauri-apps/api/core";
import { StrictMode } from "react";
import ReactDOM from "react-dom/client";

import {
  DEFAULT_URL_OF_DEV_INVOKE,
  ProviderForDevInvokeTransport,
} from "@/app/composition/provider-for-dev-invoke-transport";
import { ProviderForSimulationDataChanges } from "@/app/composition/provider-for-simulation-data-changes";
import { queryClient } from "@/app/query/query-client";
import { router } from "@/app/router/router";
import { Toaster } from "@/shared/components/ui/toast";
import { TooltipProvider } from "@/shared/components/ui/tooltip";
import { ProviderForApplicationPreferences } from "@/shared/providers/provider-for-application-preferences";
import { ProviderForTheme } from "@/shared/providers/provider-for-theme";

const mountApplication = async () => {
  let isExternalBrowserDevelopment = false;
  let initializeDevInvoke = async (): Promise<void> => {
    await Promise.resolve();
  };
  const urlOfDevInvoke = import.meta.env.VITE_DEV_INVOKE_URL ?? DEFAULT_URL_OF_DEV_INVOKE;

  if (import.meta.env.DEV) {
    isExternalBrowserDevelopment = import.meta.env.VITE_DEV_INVOKE_ENABLED === "1" && !isTauri();
    if (isExternalBrowserDevelopment) {
      const { setupDevInvoke } = await import("tauri-plugin-dev-invoke-api");
      initializeDevInvoke = async () => {
        await setupDevInvoke({ url: urlOfDevInvoke });
      };
    }
  }

  const rootElement = document.getElementById("root");
  if (!rootElement) {
    throw new Error("The root element was not found.");
  }

  ReactDOM.createRoot(rootElement).render(
    <StrictMode>
      <QueryClientProvider client={queryClient}>
        <ProviderForDevInvokeTransport
          enabled={isExternalBrowserDevelopment}
          initializeDevInvoke={initializeDevInvoke}
          url={urlOfDevInvoke}
        >
          <ProviderForApplicationPreferences>
            <ProviderForTheme>
              <ProviderForSimulationDataChanges>
                <TooltipProvider>
                  <QueryErrorResetBoundary>
                    <RouterProvider router={router} />
                  </QueryErrorResetBoundary>
                  <Toaster />
                </TooltipProvider>
              </ProviderForSimulationDataChanges>
            </ProviderForTheme>
          </ProviderForApplicationPreferences>
        </ProviderForDevInvokeTransport>
      </QueryClientProvider>
    </StrictMode>,
  );
};

const rethrowApplicationStartupError = (error: unknown): void => {
  queueMicrotask(() => {
    if (error instanceof Error) {
      throw error;
    }

    throw new Error("Application startup failed.");
  });
};

mountApplication().catch(rethrowApplicationStartupError);
