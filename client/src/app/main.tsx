import "@/app/styles/index.css";

import { QueryClientProvider, QueryErrorResetBoundary } from "@tanstack/react-query";
import { RouterProvider } from "@tanstack/react-router";
import { isTauri } from "@tauri-apps/api/core";
import { type ReactNode, StrictMode } from "react";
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
import { ProviderForTheme } from "@/shared/providers/provider-for-theme";

const loadDevelopmentTools = async (): Promise<ReactNode> => {
  if (!import.meta.env.DEV) {
    return null;
  }

  const [
    { TanStackDevtools },
    { formDevtoolsPlugin },
    { ReactQueryDevtoolsPanel },
    { TanStackRouterDevtoolsPanel },
  ] = await Promise.all([
    import("@tanstack/react-devtools"),
    import("@tanstack/react-form-devtools"),
    import("@tanstack/react-query-devtools"),
    import("@tanstack/react-router-devtools"),
  ]);

  return (
    <TanStackDevtools
      plugins={[
        formDevtoolsPlugin(),
        {
          name: "TanStack Query",
          render: <ReactQueryDevtoolsPanel />,
        },
        {
          name: "TanStack Router",
          render: <TanStackRouterDevtoolsPanel router={router} />,
        },
      ]}
    />
  );
};

const mountApplication = async () => {
  let developmentTools: ReactNode = null;
  let isExternalBrowserDevelopment = false;
  let initializeDevInvoke = async (): Promise<void> => {};
  const urlOfDevInvoke = import.meta.env.VITE_DEV_INVOKE_URL ?? DEFAULT_URL_OF_DEV_INVOKE;

  if (import.meta.env.DEV) {
    const { initializeDevelopmentOverrides } =
      await import("@/app/composition/initialize-development-overrides");
    initializeDevelopmentOverrides();

    isExternalBrowserDevelopment = import.meta.env.VITE_DEV_INVOKE_ENABLED === "1" && !isTauri();
    if (isExternalBrowserDevelopment) {
      const { setupDevInvoke } = await import("tauri-plugin-dev-invoke-api");
      initializeDevInvoke = async () => {
        await setupDevInvoke({ url: urlOfDevInvoke });
      };
    }

    developmentTools = await loadDevelopmentTools();
  }

  const rootElement = document.getElementById("root");
  if (!rootElement) {
    throw new Error("The root element was not found.");
  }

  ReactDOM.createRoot(rootElement).render(
    <StrictMode>
      <QueryClientProvider client={queryClient}>
        <ProviderForTheme>
          <ProviderForDevInvokeTransport
            enabled={isExternalBrowserDevelopment}
            initializeDevInvoke={initializeDevInvoke}
            url={urlOfDevInvoke}
          >
            <ProviderForSimulationDataChanges>
              <TooltipProvider>
                <QueryErrorResetBoundary>
                  <RouterProvider router={router} />
                </QueryErrorResetBoundary>
                <Toaster />
                {developmentTools}
              </TooltipProvider>
            </ProviderForSimulationDataChanges>
          </ProviderForDevInvokeTransport>
        </ProviderForTheme>
      </QueryClientProvider>
    </StrictMode>,
  );
};

await mountApplication();
