import { ENTITY_KEY } from "@entities/entity-key";
import { ENTITY_REGISTRY } from "@entities/entity-registry";
import { capitalizeFirst } from "@shared/lib/strings";
import { Outlet, createFileRoute } from "@tanstack/react-router";

const PROJECT_DEFINITION = ENTITY_REGISTRY[ENTITY_KEY.PROJECT];

const Route = createFileRoute("/projects")({
  component: Outlet,
  staticData: { breadcrumb: capitalizeFirst(PROJECT_DEFINITION.names.plural) },
});

export { Route };
