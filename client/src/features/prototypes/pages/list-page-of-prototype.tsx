import { IconPlus } from "@tabler/icons-react";
import { Link } from "@tanstack/react-router";

import { useRouteRegistry } from "@/app/router/route-registry-context";
import { ListOfEntities } from "@/entities/components/list-of-entities";
import { getNameOfEntity } from "@/entities/definition-of-entity";
import { DEFINITION_OF_PROTOTYPE } from "@/entities/entity-registry";
import { queriesOfPrototype } from "@/features/prototypes/api/prototype.queries";
import { Route as routeOfProject } from "@/routes/projects/$idOfProject/route";
import { Page } from "@/shared/components/layout/page";
import { ListItem } from "@/shared/components/lists/list";
import { Button } from "@/shared/components/ui/button";
import { capitalizeFirst } from "@/shared/lib/strings";

const nameOfPrototypeInSingular = getNameOfEntity(DEFINITION_OF_PROTOTYPE);
const nameOfPrototypeInPlural = getNameOfEntity(DEFINITION_OF_PROTOTYPE, {
  grammaticalNumber: "plural",
});

const ListPageOfPrototype = ({
  onSearchChange,
  searchQuery,
}: {
  onSearchChange: (value: string) => void;
  searchQuery: string;
}) => {
  const project = routeOfProject.useLoaderData();
  const routeRegistry = useRouteRegistry();

  return (
    <Page
      actions={
        <Button
          nativeButton={false}
          render={
            <Link
              params={{ idOfProject: project.id }}
              to={routeRegistry.projects.prototypes.create.to}
            />
          }
          size="sm"
        >
          <IconPlus />
          New {nameOfPrototypeInSingular}
        </Button>
      }
      subtitle={`${capitalizeFirst(nameOfPrototypeInPlural)} associated with ${project.name}.`}
      title={capitalizeFirst(nameOfPrototypeInPlural)}
    >
      <ListOfEntities
        actionOfEmptyList={
          <Button
            nativeButton={false}
            render={
              <Link
                params={{ idOfProject: project.id }}
                to={routeRegistry.projects.prototypes.create.to}
              />
            }
            size="sm"
          >
            <IconPlus />
            New {nameOfPrototypeInSingular}
          </Button>
        }
        definition={DEFINITION_OF_PROTOTYPE}
        descriptionOfEmptyList={`${capitalizeFirst(nameOfPrototypeInPlural)} associated with ${project.name} hold game ideas and source prototypes in one place.`}
        onSearchChange={onSearchChange}
        queryOptions={queriesOfPrototype.list(project.id)}
        renderItem={(prototype) => (
          <ListItem
            description={prototype.description}
            name={prototype.name}
            render={
              <Link
                params={{ idOfProject: project.id, idOfPrototype: prototype.id }}
                to={routeRegistry.projects.prototypes.detail.to}
              />
            }
          />
        )}
        searchQuery={searchQuery}
      />
    </Page>
  );
};

export { ListPageOfPrototype };
