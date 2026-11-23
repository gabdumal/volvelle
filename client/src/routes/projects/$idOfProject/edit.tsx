import { ENTITY_KEY } from "@entities/entity-key";
import { ENTITY_REGISTRY } from "@entities/entity-registry";
import { EditPageOfProject } from "@features/projects/pages/edit-page-of-project";
import { capitalizeFirst } from "@shared/lib/strings";
import { createFileRoute } from "@tanstack/react-router";

const PROJECT_DEFINITION = ENTITY_REGISTRY[ENTITY_KEY.PROJECT];

const Route = createFileRoute("/projects/$idOfProject/edit")({
  component: EditPageOfProject,
  staticData: { breadcrumb: `Edit ${capitalizeFirst(PROJECT_DEFINITION.names.singular)}` },
});

export { Route };
