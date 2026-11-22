import { ViewTransition } from "react";
import { Outlet } from "react-router";

import { AppHeader } from "@/components/navigation/app-header";
import { AppSidebar } from "@/components/navigation/app-sidebar";
import { SidebarInset, SidebarProvider } from "@/components/ui/sidebar";

const ApplicationLayout = () => (
  <SidebarProvider>
    <AppSidebar />
    <SidebarInset>
      <AppHeader />
      <div className="flex flex-1 flex-col items-center-safe justify-center-safe overflow-auto">
        <ViewTransition>
          <Outlet />
        </ViewTransition>
      </div>
    </SidebarInset>
  </SidebarProvider>
);

export { ApplicationLayout };
