import type { ReactElement } from "react";

import {
  IconCode,
  IconFileText,
  IconFolder,
  IconFolderOpen,
  IconLayoutDashboard,
  IconSettings,
  IconUniverse,
} from "@tabler/icons-react";
import { Link, useMatches, useRouterState } from "@tanstack/react-router";

import {
  type SidebarNavigationIcon,
  type SidebarNavigationNode,
  type SidebarNavigationSection,
  buildSidebarNavigationTree,
  getSidebarNavigationItems,
  isSidebarNavigationItemActive,
  isSidebarNavigationItemCurrent,
} from "@/app/router/sidebar-navigation";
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
  SidebarMenuSub,
  SidebarMenuSubButton,
  SidebarMenuSubItem,
  useSidebar,
} from "@/shared/components/ui/sidebar";
import { EMPTY } from "@/shared/lib/utils";

const STROKE_WIDTH_OF_LOGOTYPE = 1.75;

const SECTION_ORDER: readonly SidebarNavigationSection[] = ["workspace", "footer"];

const Logotype = () => (
  <div className="flex aspect-square size-8 items-center justify-center rounded-xl bg-sidebar-primary text-sidebar-primary-foreground">
    <IconUniverse className="size-5" stroke={STROKE_WIDTH_OF_LOGOTYPE} />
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

const renderIcon = (icon: SidebarNavigationIcon | null) => {
  switch (icon) {
    case "dashboard":
      return <IconLayoutDashboard aria-hidden="true" />;
    case "file-code":
      return <IconCode aria-hidden="true" />;
    case "file-text":
      return <IconFileText aria-hidden="true" />;
    case "folder":
      return <IconFolder aria-hidden="true" />;
    case "folder-open":
      return <IconFolderOpen aria-hidden="true" />;
    case "settings":
      return <IconSettings aria-hidden="true" />;
    case null:
    default:
      return null;
  }
};

const renderNestedNavigationItem = (
  item: SidebarNavigationNode,
  pathname: string,
  closeMobileSidebar: () => void,
): ReactElement => {
  const isActive = isSidebarNavigationItemActive(item, pathname);

  return (
    <SidebarMenuSubItem key={item.id}>
      <SidebarMenuSubButton
        aria-current={isSidebarNavigationItemCurrent(item, pathname) ? "page" : false}
        isActive={isActive}
        render={
          <Link
            activeOptions={{ exact: item.activeMatch !== "subtree" }}
            onClick={closeMobileSidebar}
            to={item.to}
          />
        }
      >
        {renderIcon(item.icon ?? null)}
        <span>{item.label}</span>
      </SidebarMenuSubButton>
      {item.children.length > EMPTY ? (
        <SidebarMenuSub>
          {item.children.map((child) =>
            renderNestedNavigationItem(child, pathname, closeMobileSidebar),
          )}
        </SidebarMenuSub>
      ) : null}
    </SidebarMenuSubItem>
  );
};

const renderRootNavigationItem = (
  item: SidebarNavigationNode,
  pathname: string,
  closeMobileSidebar: () => void,
): ReactElement => {
  const isActive = isSidebarNavigationItemActive(item, pathname);

  return (
    <SidebarMenuItem key={item.id}>
      <SidebarMenuButton
        aria-current={isSidebarNavigationItemCurrent(item, pathname) ? "page" : false}
        isActive={isActive}
        render={
          <Link
            activeOptions={{ exact: item.activeMatch !== "subtree" }}
            onClick={closeMobileSidebar}
            to={item.to}
          />
        }
        tooltip={item.label}
      >
        {renderIcon(item.icon ?? null)}
        <span>{item.label}</span>
      </SidebarMenuButton>
      {item.children.length > EMPTY ? (
        <SidebarMenuSub>
          {item.children.map((child) =>
            renderNestedNavigationItem(child, pathname, closeMobileSidebar),
          )}
        </SidebarMenuSub>
      ) : null}
    </SidebarMenuItem>
  );
};

const AppSidebar = () => {
  const matches = useMatches();
  const pathname = useRouterState({ select: (state) => state.location.pathname });
  const { isMobile, setOpenMobile } = useSidebar();
  const closeMobileSidebar = () => {
    if (isMobile) {
      setOpenMobile(false);
    }
  };
  const navigationTree = buildSidebarNavigationTree(getSidebarNavigationItems(matches));
  const navigationBySection = new Map<SidebarNavigationSection, SidebarNavigationNode[]>();

  for (const section of SECTION_ORDER) {
    navigationBySection.set(
      section,
      navigationTree.filter((item) => (item.section ?? "workspace") === section),
    );
  }

  const workspaceNavigation = navigationBySection.get("workspace") ?? [];
  const footerNavigation = navigationBySection.get("footer") ?? [];

  return (
    <Sidebar collapsible="icon" variant="sidebar">
      <SidebarHeader>
        <AppBranding />
      </SidebarHeader>

      <SidebarContent>
        {workspaceNavigation.length > EMPTY ? (
          <SidebarGroup>
            <SidebarGroupLabel>Workspace</SidebarGroupLabel>
            <SidebarGroupContent>
              <nav aria-label="Workspace navigation">
                <SidebarMenu>
                  {workspaceNavigation.map((item) =>
                    renderRootNavigationItem(item, pathname, closeMobileSidebar),
                  )}
                </SidebarMenu>
              </nav>
            </SidebarGroupContent>
          </SidebarGroup>
        ) : null}
      </SidebarContent>

      {footerNavigation.length > EMPTY ? (
        <SidebarFooter>
          <nav aria-label="Application settings navigation">
            <SidebarMenu>
              {footerNavigation.map((item) =>
                renderRootNavigationItem(item, pathname, closeMobileSidebar),
              )}
            </SidebarMenu>
          </nav>
        </SidebarFooter>
      ) : null}
    </Sidebar>
  );
};

export { AppSidebar };
