import { createFileRoute } from "@tanstack/react-router";

import { getNameOfEntity } from "@/entities/definition-of-entity";
import { DEFINITION_OF_PROTOTYPE } from "@/entities/entity-registry";
import { CreatePageOfPrototype } from "@/features/prototypes/pages/create-page-of-prototype";

const Route = createFileRoute("/projects/$idOfProject/prototypes/new")({
  component: CreatePageOfPrototype,
  staticData: { breadcrumb: `Create ${getNameOfEntity(DEFINITION_OF_PROTOTYPE)}` },
});

export { Route };
