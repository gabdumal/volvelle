import { createFileRoute } from "@tanstack/react-router";

import { getNameOfEntity } from "@/entities/definition-of-entity";
import { DEFINITION_OF_PROTOTYPE } from "@/entities/entity-registry";
import { EditPageOfPrototype } from "@/features/prototypes/pages/edit-page-of-prototype";
import { capitalizeFirst } from "@/shared/lib/strings";

const Route = createFileRoute("/projects/$idOfProject/prototypes/$idOfPrototype/edit")({
  component: EditPageOfPrototype,
  staticData: { breadcrumb: `Edit ${capitalizeFirst(getNameOfEntity(DEFINITION_OF_PROTOTYPE))}` },
});

export { Route };
