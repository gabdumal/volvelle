import "@/app/styles/index.css";

import { TanStackDevtools } from "@tanstack/react-devtools";
import { formDevtoolsPlugin } from "@tanstack/react-form-devtools";
import { QueryClientProvider, QueryErrorResetBoundary } from "@tanstack/react-query";
import { ReactQueryDevtoolsPanel } from "@tanstack/react-query-devtools";
import { RouterProvider } from "@tanstack/react-router";
import { TanStackRouterDevtoolsPanel } from "@tanstack/react-router-devtools";
import { StrictMode } from "react";
import ReactDOM from "react-dom/client";
import { setupDevInvoke } from "tauri-plugin-dev-invoke-api";

import { queryClient } from "@/app/query/query-client";
import { router } from "@/app/router/router";
import { Toaster } from "@/shared/components/ui/toast";
import { TooltipProvider } from "@/shared/components/ui/tooltip";
import { ProviderForTheme } from "@/shared/providers/provider-for-theme";

const mountApplication = async () => {
  if (import.meta.env.DEV) {
    const { initializeDevelopmentOverrides } =
      await import("@/app/composition/initialize-development-overrides");
    initializeDevelopmentOverrides();
    await setupDevInvoke();
  }

  const rootElement = document.getElementById("root");
  if (!rootElement) {
    throw new Error("The root element was not found.");
  }

  ReactDOM.createRoot(rootElement).render(
    <StrictMode>
      <QueryClientProvider client={queryClient}>
        <ProviderForTheme>
          <TooltipProvider>
            <QueryErrorResetBoundary>
              <RouterProvider router={router} />
            </QueryErrorResetBoundary>
            <Toaster />
            {import.meta.env.DEV ? (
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
            ) : null}
          </TooltipProvider>
        </ProviderForTheme>
      </QueryClientProvider>
    </StrictMode>,
  );
};

await mountApplication();
