import { ENTITY_KEY } from "@entities/entity-key";
import { ENTITY_REGISTRY } from "@entities/entity-registry";
import { CreatePageOfPrototype } from "@features/prototypes/pages/create-page-of-prototype";
import { createFileRoute } from "@tanstack/react-router";

const PROTOTYPE_DEFINITION = ENTITY_REGISTRY[ENTITY_KEY.PROTOTYPE];

const Route = createFileRoute("/projects/$idOfProject/prototypes/new")({
  component: CreatePageOfPrototype,
  staticData: { breadcrumb: `Create ${PROTOTYPE_DEFINITION.names.singular}` },
});

export { Route };
