import { createFileRoute } from "@tanstack/react-router";

import { getNameOfEntity } from "@/entities/definition-of-entity";
import { DEFINITION_OF_PROJECT } from "@/entities/entity-registry";
import { CreatePageOfProject } from "@/features/projects/pages/create-page-of-project";

const Route = createFileRoute("/projects/new")({
  component: CreatePageOfProject,
  staticData: { breadcrumb: `Create ${getNameOfEntity(DEFINITION_OF_PROJECT)}` },
});

export { Route };
