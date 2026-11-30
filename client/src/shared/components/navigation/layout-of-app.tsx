import { Outlet } from "@tanstack/react-router";

import { HeaderOfApp } from "@/shared/components/navigation/header-of-app";
import { SidebarOfApp } from "@/shared/components/navigation/sidebar-of-app";
import { SidebarProvider } from "@/shared/components/ui/sidebar";

const CLASS_NAME_OF_SIDEBAR_INSET = [
  "relative flex min-h-0 w-full flex-1 flex-col overflow-hidden bg-background",
  "md:peer-data-[variant=inset]:m-2 md:peer-data-[variant=inset]:ml-0",
  "md:peer-data-[variant=inset]:rounded-2xl md:peer-data-[variant=inset]:shadow-sm",
  "md:peer-data-[variant=inset]:peer-data-[state=collapsed]:ml-2 [&>main]:min-h-0",
].join(" ");

const LayoutOfApp = () => (
  <SidebarProvider>
    <SidebarOfApp />
    <div className={CLASS_NAME_OF_SIDEBAR_INSET} data-slot="sidebar-inset">
      <HeaderOfApp />
      <main className="flex flex-1 flex-col items-center-safe justify-center-safe overflow-auto">
        <Outlet />
      </main>
    </div>
  </SidebarProvider>
);

export { LayoutOfApp };
