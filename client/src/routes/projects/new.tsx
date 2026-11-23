import { ENTITY_KEY } from "@entities/entity-key";
import { ENTITY_REGISTRY } from "@entities/entity-registry";
import { CreatePageOfProject } from "@features/projects/pages/create-page-of-project";
import { createFileRoute } from "@tanstack/react-router";

const PROJECT_DEFINITION = ENTITY_REGISTRY[ENTITY_KEY.PROJECT];

const Route = createFileRoute("/projects/new")({
  component: CreatePageOfProject,
  staticData: { breadcrumb: `Create ${PROJECT_DEFINITION.names.singular}` },
});

export { Route };
