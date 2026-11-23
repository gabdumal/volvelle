import { Outlet } from "@tanstack/react-router";
import { type PropsWithChildren, ViewTransition } from "react";

import { ROUTE_REGISTRY } from "@/app/router/route-registry";
import { ProviderOfRouteRegistry } from "@/app/router/route-registry-context";
import { AppHeader } from "@/shared/components/navigation/app-header";
import { AppSidebar } from "@/shared/components/navigation/app-sidebar";
import { SidebarInset, SidebarProvider } from "@/shared/components/ui/sidebar";

const AppLayout = ({ children }: PropsWithChildren) => (
  <ProviderOfRouteRegistry registry={ROUTE_REGISTRY}>
    <SidebarProvider>
      <AppSidebar />
      <SidebarInset>
        <AppHeader />
        <div className="flex flex-1 flex-col items-center-safe justify-center-safe overflow-auto">
          <ViewTransition>{typeof children === "undefined" ? <Outlet /> : children}</ViewTransition>
        </div>
      </SidebarInset>
    </SidebarProvider>
  </ProviderOfRouteRegistry>
);

export { AppLayout };
