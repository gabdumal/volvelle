import { createFileRoute } from "@tanstack/react-router";

import { getNameOfEntity } from "@/entities/definition-of-entity";
import { DEFINITION_OF_PROJECT } from "@/entities/entity-registry";
import { EditPageOfProject } from "@/features/projects/pages/edit-page-of-project";
import { capitalizeFirst } from "@/shared/lib/strings";

const Route = createFileRoute("/projects/$idOfProject/edit")({
  component: EditPageOfProject,
  staticData: { breadcrumb: `Edit ${capitalizeFirst(getNameOfEntity(DEFINITION_OF_PROJECT))}` },
});

export { Route };
