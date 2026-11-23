import { Outlet, createFileRoute } from "@tanstack/react-router";

import { getNameOfEntity } from "@/entities/definition-of-entity";
import { DEFINITION_OF_PROJECT } from "@/entities/entity-registry";
import { capitalizeFirst } from "@/shared/lib/strings";

const nameOfProjectInPlural = getNameOfEntity(DEFINITION_OF_PROJECT, {
  grammaticalNumber: "plural",
});

const Route = createFileRoute("/projects")({
  component: Outlet,
  staticData: {
    breadcrumb: capitalizeFirst(nameOfProjectInPlural),
  },
});

export { Route };
