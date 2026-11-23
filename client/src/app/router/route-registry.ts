import { Route as routeOfOverview } from "@/routes/index";
import { Route as routeOfProjectEdit } from "@/routes/projects/$idOfProject/edit";
import { Route as routeOfProjectDetailIndex } from "@/routes/projects/$idOfProject/index";
import { Route as routeOfPrototypeEdit } from "@/routes/projects/$idOfProject/prototypes/$idOfPrototype/edit";
import { Route as routeOfPrototypeDetailIndex } from "@/routes/projects/$idOfProject/prototypes/$idOfPrototype/index";
import { Route as routeOfPrototypeDetail } from "@/routes/projects/$idOfProject/prototypes/$idOfPrototype/route";
import { Route as routeOfPrototypeList } from "@/routes/projects/$idOfProject/prototypes/index";
import { Route as routeOfPrototypeCreate } from "@/routes/projects/$idOfProject/prototypes/new";
import { Route as routeOfPrototypes } from "@/routes/projects/$idOfProject/prototypes/route";
import { Route as routeOfProjectDetail } from "@/routes/projects/$idOfProject/route";
import { Route as routeOfProjectList } from "@/routes/projects/index";
import { Route as routeOfProjectCreate } from "@/routes/projects/new";
import { Route as routeOfProjects } from "@/routes/projects/route";
import { Route as routeOfSettings } from "@/routes/settings";

// File-route ids and destinations are finalized by the generated tree; defer reading them.
const createRouteReference = <TId extends string, TTo extends string>(
  getRoute: () => { id: TId; to: TTo },
) => ({
  get id() {
    return getRoute().id;
  },
  get to() {
    return getRoute().to;
  },
});

const ROUTE_REGISTRY = {
  overview: createRouteReference(() => routeOfOverview),
  projects: {
    create: createRouteReference(() => routeOfProjectCreate),
    detail: createRouteReference(() => routeOfProjectDetail),
    detailIndex: createRouteReference(() => routeOfProjectDetailIndex),
    edit: createRouteReference(() => routeOfProjectEdit),
    list: createRouteReference(() => routeOfProjectList),
    prototypes: {
      create: createRouteReference(() => routeOfPrototypeCreate),
      detail: createRouteReference(() => routeOfPrototypeDetail),
      detailIndex: createRouteReference(() => routeOfPrototypeDetailIndex),
      edit: createRouteReference(() => routeOfPrototypeEdit),
      list: createRouteReference(() => routeOfPrototypeList),
      root: createRouteReference(() => routeOfPrototypes),
    },
    root: createRouteReference(() => routeOfProjects),
  },
  settings: createRouteReference(() => routeOfSettings),
} as const;

type RouteRegistry = typeof ROUTE_REGISTRY;

export { ROUTE_REGISTRY };
export type { RouteRegistry };
