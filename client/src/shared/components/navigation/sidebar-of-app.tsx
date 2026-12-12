import {
  IconActivity,
  IconFolder,
  IconHome,
  IconSettings,
  IconUniverse,
} from "@tabler/icons-react";
import { Link, useRouterState } from "@tanstack/react-router";

import {
  Sidebar,
  SidebarContent,
  SidebarFooter,
  SidebarGroup,
  SidebarGroupContent,
  SidebarGroupLabel,
  SidebarHeader,
  SidebarMenu,
  SidebarMenuButton,
  SidebarMenuItem,
  useSidebar,
} from "@/shared/components/ui/sidebar";
import { isPathWithinRoute } from "@/shared/router/is-path-within-route";

const STROKE_WIDTH_OF_LOGOTYPE = 1.75;

const Logotype = () => (
  <div className="flex aspect-square size-8 items-center justify-center rounded-xl bg-sidebar-primary text-sidebar-primary-foreground">
    <IconUniverse className="size-5" stroke={STROKE_WIDTH_OF_LOGOTYPE} />
  </div>
);

const BrandingOfApp = () => (
  <SidebarMenu>
    <SidebarMenuItem>
      <div className="flex items-center gap-3 px-2 py-2 transition-[width,height,padding] duration-200 ease-linear group-data-[collapsible=icon]:px-0">
        <Logotype />
        <div className="grid flex-1 text-left leading-tight">
          <span className="truncate text-sm font-semibold">Volvelle</span>
          <span className="truncate text-xs text-sidebar-foreground/70">
            Game design workspace.
          </span>
        </div>
      </div>
    </SidebarMenuItem>
  </SidebarMenu>
);

const SidebarOfApp = () => {
  const pathname = useRouterState({ select: (state) => state.location.pathname });
  const { isMobile, setOpenMobile } = useSidebar();
  const closeMobileSidebar = (): void => {
    if (isMobile) {
      setOpenMobile(false);
    }
  };
  const isOverviewActive = pathname === "/";
  const isProjectsActive = isPathWithinRoute(pathname, "/projects");
  const isSimulationQueueActive = isPathWithinRoute(pathname, "/simulations");

  return (
    <Sidebar collapsible="icon" variant="sidebar">
      <SidebarHeader>
        <BrandingOfApp />
      </SidebarHeader>
      <SidebarContent>
        <SidebarGroup>
          <SidebarGroupLabel>Workspace</SidebarGroupLabel>
          <SidebarGroupContent>
            <nav aria-label="Workspace navigation">
              <SidebarMenu>
                <SidebarMenuItem>
                  <SidebarMenuButton
                    aria-current={isOverviewActive ? "page" : false}
                    isActive={isOverviewActive}
                    render={<Link onClick={closeMobileSidebar} to="/" />}
                    tooltip="Overview"
                  >
                    <IconHome aria-hidden="true" />
                    <span>Overview</span>
                  </SidebarMenuButton>
                </SidebarMenuItem>
                <SidebarMenuItem>
                  <SidebarMenuButton
                    aria-current={isProjectsActive ? "page" : false}
                    isActive={isProjectsActive}
                    render={<Link onClick={closeMobileSidebar} to="/projects" />}
                    tooltip="Projects"
                  >
                    <IconFolder aria-hidden="true" />
                    <span>Projects</span>
                  </SidebarMenuButton>
                </SidebarMenuItem>
                <SidebarMenuItem>
                  <SidebarMenuButton
                    aria-current={isSimulationQueueActive ? "page" : false}
                    isActive={isSimulationQueueActive}
                    render={<Link onClick={closeMobileSidebar} to="/simulations" />}
                    tooltip="Simulation queue"
                  >
                    <IconActivity aria-hidden="true" />
                    <span>Simulation queue</span>
                  </SidebarMenuButton>
                </SidebarMenuItem>
              </SidebarMenu>
            </nav>
          </SidebarGroupContent>
        </SidebarGroup>
      </SidebarContent>
      <SidebarFooter>
        <nav aria-label="Application settings navigation">
          <SidebarMenu>
            <SidebarMenuItem>
              <SidebarMenuButton
                aria-current={pathname === "/settings" ? "page" : false}
                isActive={pathname === "/settings"}
                render={<Link onClick={closeMobileSidebar} to="/settings" />}
                tooltip="Settings"
              >
                <IconSettings aria-hidden="true" />
                <span>Settings</span>
              </SidebarMenuButton>
            </SidebarMenuItem>
          </SidebarMenu>
        </nav>
      </SidebarFooter>
    </Sidebar>
  );
};

export { SidebarOfApp };
