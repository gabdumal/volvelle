type SidebarNavigationSection = "footer" | "workspace";

type SidebarNavigationIcon =
  | "dashboard"
  | "file-code"
  | "file-text"
  | "folder"
  | "folder-open"
  | "settings";

interface SidebarNavigationItem {
  activeMatch?: "exact" | "subtree";
  icon?: SidebarNavigationIcon;
  id: string;
  label: string;
  order?: number;
  parentId?: string;
  section?: SidebarNavigationSection;
  to: string;
}

interface SidebarNavigationContext {
  loaderData: unknown;
  params: unknown;
}

type SidebarNavigationFactory = (
  context: SidebarNavigationContext,
) => readonly SidebarNavigationItem[];

type SidebarNavigationDefinition = readonly SidebarNavigationItem[] | SidebarNavigationFactory;

interface SidebarNavigationNode extends SidebarNavigationItem {
  children: SidebarNavigationNode[];
}

interface SidebarNavigationRouteStaticData {
  sidebarNavigation?: SidebarNavigationDefinition;
}

const DEFAULT_ORDER = 0;
const ROOT_PATH = "/";
const ROOT_PATH_LENGTH = ROOT_PATH.length;

const compareNavigationItems = (left: SidebarNavigationNode, right: SidebarNavigationNode) =>
  (left.order ?? DEFAULT_ORDER) - (right.order ?? DEFAULT_ORDER);

const normalizePathname = (pathname: string): string => {
  const normalizedPathname = pathname.replace(/\/+$/u, "");

  return normalizedPathname.length > ROOT_PATH_LENGTH ? normalizedPathname : ROOT_PATH;
};

const isSidebarNavigationRouteStaticData = (
  value: unknown,
): value is SidebarNavigationRouteStaticData =>
  typeof value === "object" && value !== null && "sidebarNavigation" in value;

const isRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === "object" && value !== null;

const getSidebarNavigationItems = (matches: readonly unknown[]): SidebarNavigationItem[] =>
  matches.flatMap((match) => {
    if (!isRecord(match) || !isSidebarNavigationRouteStaticData(match.staticData)) {
      return [];
    }

    const { sidebarNavigation } = match.staticData;

    if (typeof sidebarNavigation === "undefined") {
      return [];
    }

    if (typeof sidebarNavigation === "function") {
      const loaderData = "loaderData" in match ? match.loaderData : null;
      const params = "params" in match ? match.params : null;

      return sidebarNavigation({ loaderData, params });
    }

    return sidebarNavigation;
  });

const buildSidebarNavigationTree = (
  items: readonly SidebarNavigationItem[],
): SidebarNavigationNode[] => {
  const nodesById = new Map<string, SidebarNavigationNode>();

  for (const item of items) {
    nodesById.set(item.id, { ...item, children: [] });
  }

  const roots: SidebarNavigationNode[] = [];

  for (const node of nodesById.values()) {
    const { parentId } = node;
    const parent = typeof parentId === "string" ? (nodesById.get(parentId) ?? null) : null;
    let wouldCreateCycle = false;
    let ancestor = parent;

    while (ancestor !== null) {
      if (ancestor.id === node.id) {
        wouldCreateCycle = true;
        break;
      }

      const ancestorParentId = ancestor.parentId;
      ancestor =
        typeof ancestorParentId === "string" ? (nodesById.get(ancestorParentId) ?? null) : null;
    }

    if (parent !== null && parent !== node && !wouldCreateCycle) {
      parent.children.push(node);
    } else {
      if (wouldCreateCycle) {
        delete node.parentId;
      }

      roots.push(node);
    }
  }

  const sortTree = (nodes: SidebarNavigationNode[]) => {
    nodes.sort(compareNavigationItems);

    for (const node of nodes) {
      sortTree(node.children);
    }
  };

  sortTree(roots);

  return roots;
};

const isSidebarNavigationItemCurrent = (item: SidebarNavigationItem, pathname: string): boolean =>
  normalizePathname(pathname) === normalizePathname(item.to);

const isSidebarNavigationItemActive = (item: SidebarNavigationItem, pathname: string): boolean => {
  const normalizedPathname = normalizePathname(pathname);
  const normalizedDestination = normalizePathname(item.to);

  if (item.activeMatch === "subtree") {
    return (
      isSidebarNavigationItemCurrent(item, pathname) ||
      normalizedPathname.startsWith(`${normalizedDestination}/`)
    );
  }

  return isSidebarNavigationItemCurrent(item, pathname);
};

// Each matched route contributes navigation nodes. Ancestors can declare
// Siblings; descendants can add the selected entity using their loader data.
declare module "@tanstack/react-router" {
  interface StaticDataRouteOption {
    sidebarNavigation?: SidebarNavigationDefinition;
  }
}

export {
  buildSidebarNavigationTree,
  getSidebarNavigationItems,
  isSidebarNavigationItemActive,
  isSidebarNavigationItemCurrent,
  type SidebarNavigationContext,
  type SidebarNavigationDefinition,
  type SidebarNavigationFactory,
  type SidebarNavigationIcon,
  type SidebarNavigationItem,
  type SidebarNavigationNode,
  type SidebarNavigationSection,
};
