import { ENTITY_KEY } from "@entities/entity-key";
import { ENTITY_REGISTRY } from "@entities/entity-registry";
import { EditPageOfPrototype } from "@features/prototypes/pages/edit-page-of-prototype";
import { capitalizeFirst } from "@shared/lib/strings";
import { createFileRoute } from "@tanstack/react-router";

const PROTOTYPE_DEFINITION = ENTITY_REGISTRY[ENTITY_KEY.PROTOTYPE];

const Route = createFileRoute("/projects/$idOfProject/prototypes/$idOfPrototype/edit")({
  component: EditPageOfPrototype,
  staticData: { breadcrumb: `Edit ${capitalizeFirst(PROTOTYPE_DEFINITION.names.singular)}` },
});

export { Route };
