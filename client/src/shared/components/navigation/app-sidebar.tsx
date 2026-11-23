import { IconFolder, IconLayoutDashboard, IconOrbit, IconSettings } from "@tabler/icons-react";
import { Link, useRouterState } from "@tanstack/react-router";

import { useRouteRegistry } from "@/app/router/route-registry-context";
import { getNameOfEntity } from "@/entities/definition-of-entity";
import { DEFINITION_OF_PROJECT } from "@/entities/entity-registry";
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
} from "@/shared/components/ui/sidebar";
import { capitalizeFirst } from "@/shared/lib/strings";
import { EMPTY } from "@/shared/lib/utils";

const STROKE_WIDTH_OF_LOGOTYPE = 1.75;

const Logotype = () => (
  <div className="flex aspect-square size-8 items-center justify-center rounded-xl bg-sidebar-primary text-sidebar-primary-foreground">
    <IconOrbit className="size-5" stroke={STROKE_WIDTH_OF_LOGOTYPE} />
  </div>
);

const AppDescription = () => (
  <div className="grid flex-1 text-left leading-tight">
    <span className="truncate text-sm font-semibold">Volvelle</span>
    <span className="truncate text-xs text-sidebar-foreground/70">Game design workspace.</span>
  </div>
);

const AppBranding = () => (
  <SidebarMenu>
    <SidebarMenuItem>
      <div className="flex items-center gap-3 px-2 py-2 transition-[width,height,padding] duration-200 ease-linear group-data-[collapsible=icon]:px-0">
        <Logotype />
        <AppDescription />
      </div>
    </SidebarMenuItem>
  </SidebarMenu>
);

const isPathActive = (pathname: string, path: string) => {
  const pathnameSegments = pathname.split("/");
  const pathSegments = path.split("/");
  const matchingPath = pathnameSegments.slice(EMPTY, pathSegments.length).join("/");

  return matchingPath === path;
};

const nameOfProjectInPlural = getNameOfEntity(DEFINITION_OF_PROJECT, {
  grammaticalNumber: "plural",
});

const AppSidebar = () => {
  const routeRegistry = useRouteRegistry();
  const pathname = useRouterState({ select: (state) => state.location.pathname });
  const isOverviewPageActive = pathname === routeRegistry.overview.to;
  const labelOfProjects = capitalizeFirst(nameOfProjectInPlural);
  const isAnyPageOfProjectsActive = isPathActive(pathname, routeRegistry.projects.root.to);
  const isSettingsPageActive = isPathActive(pathname, routeRegistry.settings.to);

  return (
    <Sidebar collapsible="icon" variant="sidebar">
      <SidebarHeader>
        <AppBranding />
      </SidebarHeader>

      <SidebarContent>
        <SidebarGroup>
          <SidebarGroupLabel>Workspace</SidebarGroupLabel>
          <SidebarGroupContent>
            <SidebarMenu>
              <SidebarMenuItem>
                <SidebarMenuButton
                  isActive={isOverviewPageActive}
                  render={<Link activeOptions={{ exact: true }} to={routeRegistry.overview.to} />}
                  tooltip="Overview"
                >
                  <IconLayoutDashboard />
                  <span>Overview</span>
                </SidebarMenuButton>
              </SidebarMenuItem>
              <SidebarMenuItem>
                <SidebarMenuButton
                  isActive={isAnyPageOfProjectsActive}
                  render={<Link to={routeRegistry.projects.root.to} />}
                  tooltip={labelOfProjects}
                >
                  <IconFolder />
                  <span>{labelOfProjects}</span>
                </SidebarMenuButton>
              </SidebarMenuItem>
            </SidebarMenu>
          </SidebarGroupContent>
        </SidebarGroup>
      </SidebarContent>

      <SidebarFooter>
        <SidebarMenu>
          <SidebarMenuItem>
            <SidebarMenuButton
              isActive={isSettingsPageActive}
              render={<Link to={routeRegistry.settings.to} />}
              tooltip="Settings"
            >
              <IconSettings />
              <span>Settings</span>
            </SidebarMenuButton>
          </SidebarMenuItem>
        </SidebarMenu>
      </SidebarFooter>
    </Sidebar>
  );
};

export { AppSidebar };
