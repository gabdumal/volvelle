import { Outlet, createFileRoute } from "@tanstack/react-router";

import { getNameOfEntity } from "@/entities/definition-of-entity";
import { DEFINITION_OF_PROTOTYPE } from "@/entities/entity-registry";
import { capitalizeFirst } from "@/shared/lib/strings";

const nameOfPrototypeInPlural = getNameOfEntity(DEFINITION_OF_PROTOTYPE, {
  grammaticalNumber: "plural",
});

const Route = createFileRoute("/projects/$idOfProject/prototypes")({
  component: Outlet,
  staticData: {
    breadcrumb: capitalizeFirst(nameOfPrototypeInPlural),
  },
});

export { Route };
