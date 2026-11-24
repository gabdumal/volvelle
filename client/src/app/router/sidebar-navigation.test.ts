import { describe, expect, it } from "vite-plus/test";

import {
  type SidebarNavigationContext,
  type SidebarNavigationItem,
  buildSidebarNavigationTree,
  getSidebarNavigationItems,
  isSidebarNavigationItemActive,
  isSidebarNavigationItemCurrent,
} from "@/app/router/sidebar-navigation";

const SINGLE_NAVIGATION_ITEM_COUNT = 1;

const ITEMS: readonly SidebarNavigationItem[] = [
  {
    activeMatch: "subtree",
    id: "projects",
    label: "Projects",
    section: "workspace",
    to: "/projects",
  },
  {
    id: "project:one",
    label: "My project",
    parentId: "projects",
    to: "/projects/one",
  },
  {
    activeMatch: "subtree",
    id: "prototypes",
    label: "Prototypes",
    parentId: "project:one",
    to: "/projects/one/prototypes",
  },
  {
    id: "prototype:one",
    label: "First prototype",
    parentId: "prototypes",
    to: "/projects/one/prototypes/one",
  },
];

describe("sidebar navigation", () => {
  it("collects static and loader-driven items from matched routes", () => {
    const items = getSidebarNavigationItems([
      {
        loaderData: null,
        params: {},
        staticData: {
          sidebarNavigation: [
            {
              id: "projects",
              label: "Projects",
              section: "workspace",
              to: "/projects",
            },
          ],
        },
      },
      {
        loaderData: { name: "My project" },
        params: { projectId: "project-1" },
        staticData: {
          sidebarNavigation: ({ loaderData, params }: SidebarNavigationContext) => {
            if (
              typeof loaderData !== "object" ||
              loaderData === null ||
              !("name" in loaderData) ||
              typeof loaderData.name !== "string" ||
              typeof params !== "object" ||
              params === null ||
              !("projectId" in params) ||
              typeof params.projectId !== "string"
            ) {
              return [];
            }

            return [
              {
                id: `project:${params.projectId}`,
                label: loaderData.name,
                parentId: "projects",
                to: `/projects/${params.projectId}`,
              },
            ];
          },
        },
      },
    ]);

    expect(items).toEqual([
      {
        id: "projects",
        label: "Projects",
        section: "workspace",
        to: "/projects",
      },
      {
        id: "project:project-1",
        label: "My project",
        parentId: "projects",
        to: "/projects/project-1",
      },
    ]);
  });

  it("builds a nested navigation tree from route contributions", () => {
    const tree = buildSidebarNavigationTree(ITEMS);

    expect(tree).toHaveLength(SINGLE_NAVIGATION_ITEM_COUNT);
    expect(tree[0]?.id).toBe("projects");
    expect(tree[0]?.children[0]?.id).toBe("project:one");
    expect(tree[0]?.children[0]?.children[0]?.id).toBe("prototypes");
    expect(tree[0]?.children[0]?.children[0]?.children[0]?.id).toBe("prototype:one");
  });

  it("keeps malformed navigation cycles reachable instead of recursing forever", () => {
    const tree = buildSidebarNavigationTree([
      { id: "first", label: "First", parentId: "second", to: "/first" },
      { id: "second", label: "Second", parentId: "first", to: "/second" },
    ]);

    expect(tree).toHaveLength(SINGLE_NAVIGATION_ITEM_COUNT);
    expect(tree[0]?.id).toBe("first");
  });

  it("matches exact and subtree destinations", () => {
    const [projects] = buildSidebarNavigationTree(ITEMS);
    const [projectNode] = projects.children;

    expect(isSidebarNavigationItemActive(projects, "/projects/one/prototypes")).toBe(true);
    expect(isSidebarNavigationItemCurrent(projects, "/projects/one/prototypes")).toBe(false);
    expect(isSidebarNavigationItemActive(projectNode, "/projects/one/edit")).toBe(false);
  });
});
