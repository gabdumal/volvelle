import { Outlet } from "@tanstack/react-router";

import { AnnouncementOfCurrentRoute } from "@/shared/components/navigation/announcement-of-current-route";
import { HeaderOfApp } from "@/shared/components/navigation/header-of-app";
import { ProviderForSidebarPreferences } from "@/shared/components/navigation/provider-for-sidebar-preferences";
import { SidebarOfApp } from "@/shared/components/navigation/sidebar-of-app";

const CLASS_NAME_OF_SIDEBAR_INSET = [
  "relative flex min-h-0 w-full flex-1 flex-col overflow-hidden bg-background",
  "md:peer-data-[variant=inset]:m-2 md:peer-data-[variant=inset]:ml-0",
  "md:peer-data-[variant=inset]:rounded-2xl md:peer-data-[variant=inset]:shadow-sm",
  "md:peer-data-[variant=inset]:peer-data-[state=collapsed]:ml-2 [&>main]:min-h-0",
].join(" ");

const LayoutOfApp = () => (
  <ProviderForSidebarPreferences>
    <a
      className="sr-only focus:not-sr-only focus:fixed focus:top-2 focus:left-2 focus:z-50 focus:rounded-md focus:bg-background focus:px-4 focus:py-2 focus:text-foreground focus:shadow-lg"
      href="#main-content"
    >
      Skip to main content
    </a>
    <SidebarOfApp />
    <div className={CLASS_NAME_OF_SIDEBAR_INSET} data-slot="sidebar-inset">
      <HeaderOfApp />
      <main
        className="flex flex-1 flex-col items-center-safe justify-center-safe overflow-auto"
        id="main-content"
        tabIndex={-1}
      >
        <AnnouncementOfCurrentRoute />
        <Outlet />
      </main>
    </div>
  </ProviderForSidebarPreferences>
);

export { LayoutOfApp };
