import { ENTITY_KEY } from "@entities/entity-key";
import { ENTITY_REGISTRY } from "@entities/entity-registry";
import { capitalizeFirst } from "@shared/lib/strings";
import { Outlet, createFileRoute } from "@tanstack/react-router";

const PROTOTYPE_DEFINITION = ENTITY_REGISTRY[ENTITY_KEY.PROTOTYPE];

const Route = createFileRoute("/projects/$idOfProject/prototypes")({
  component: Outlet,
  staticData: { breadcrumb: capitalizeFirst(PROTOTYPE_DEFINITION.names.plural) },
});

export { Route };
