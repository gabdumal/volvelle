import {
  IconFolder,
  IconLayoutDashboard,
  IconOrbit,
  IconSettings,
} from "@tabler/icons-react";
import { NavLink, useLocation } from "react-router";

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
} from "@/components/ui/sidebar";
import {
  pathsOfProject,
  presentationOfProject,
} from "@/features/projects/presentation/presentation-of-project";
import { capitalizeFirst } from "@/lib/capitalize";

const Logotype = () => (
  <div className="flex aspect-square size-8 items-center justify-center rounded-xl bg-sidebar-primary text-sidebar-primary-foreground">
    <IconOrbit className="size-5" stroke={1.75} />
  </div>
);

const AppDescription = () => (
  <div className="grid flex-1 text-left leading-tight">
    <span className="truncate text-sm font-semibold">Volvelle</span>
    <span className="truncate text-xs text-sidebar-foreground/70">
      Game design workspace.
    </span>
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

const AppSidebar = () => {
  const { pathname } = useLocation();

  const isOverviewPageActive = pathname === "/";

  const pathOfListPageOfProjects = pathsOfProject.list;
  const labelOfProjects = capitalizeFirst(
    presentationOfProject.entity.name.plural,
  );
  const isAnyPageOfProjectsActive =
    pathname === pathOfListPageOfProjects ||
    pathname.startsWith(`${pathOfListPageOfProjects}/`);

  const isSettingsPageActive =
    pathname === "/settings" || pathname.startsWith("/settings/");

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
                  render={<NavLink end to="/" />}
                  tooltip="Overview"
                >
                  <IconLayoutDashboard />
                  <span>Overview</span>
                </SidebarMenuButton>
              </SidebarMenuItem>

              <SidebarMenuItem>
                <SidebarMenuButton
                  isActive={isAnyPageOfProjectsActive}
                  render={<NavLink to={pathOfListPageOfProjects} />}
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
              render={<NavLink to="/settings" />}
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
