import type { IdOfNavigableRouteWithoutTrailingSlash } from "@/shared/router/ids-of-routes";

/** Route IDs stay synchronized with TanStack Router's generated route tree. */
type IdOfDevelopmentRoute = IdOfNavigableRouteWithoutTrailingSlash;
const STATES_OF_DEVELOPMENT_ROUTE = ["error", "not-found", "not-loaded", "pending"] as const;

type StateOfDevelopmentRoute = (typeof STATES_OF_DEVELOPMENT_ROUTE)[number];

const REGISTRY_OF_DEVELOPMENT_ROUTES = {
  "/(simulation-queue)": "Simulations queue",
  "/projects": "Projects",
  "/projects/$idOfProject": "Project details",
  "/projects/$idOfProject/edit": "Edit project",
  "/projects/$idOfProject/prototypes/$idOfPrototype": "Prototype details",
  "/projects/$idOfProject/prototypes/$idOfPrototype/edit": "Edit prototype",
  "/projects/$idOfProject/prototypes/$idOfPrototype/variants/$idOfVariant": "Variant details",
  "/projects/$idOfProject/prototypes/$idOfPrototype/variants/$idOfVariant/edit": "Edit variant",
  "/projects/$idOfProject/prototypes/$idOfPrototype/variants/$idOfVariant/simulations":
    "Simulations of variant",
  "/projects/$idOfProject/prototypes/$idOfPrototype/variants/$idOfVariant/simulations/$idOfSimulation":
    "Simulation details",
  "/projects/$idOfProject/prototypes/$idOfPrototype/variants/$idOfVariant/simulations/$idOfSimulation/edit":
    "Edit simulation",
  "/projects/$idOfProject/prototypes/$idOfPrototype/variants/$idOfVariant/simulations/create":
    "Create simulation",
  "/projects/$idOfProject/prototypes/create": "Create prototype",
  "/projects/create": "Create project",
  "/settings": "Settings",
} satisfies Record<IdOfDevelopmentRoute, string>;

const isIdOfDevelopmentRoute = (idOfRoute: string): idOfRoute is IdOfDevelopmentRoute =>
  Object.hasOwn(REGISTRY_OF_DEVELOPMENT_ROUTES, idOfRoute);

export type { IdOfDevelopmentRoute, StateOfDevelopmentRoute };
export { isIdOfDevelopmentRoute, REGISTRY_OF_DEVELOPMENT_ROUTES, STATES_OF_DEVELOPMENT_ROUTE };
