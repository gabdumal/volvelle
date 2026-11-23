import { IconPlus } from "@tabler/icons-react";
import { Link } from "@tanstack/react-router";

import { useRouteRegistry } from "@/app/router/route-registry-context";
import { ListOfEntities } from "@/entities/components/list-of-entities";
import { getNameOfEntity } from "@/entities/definition-of-entity";
import { DEFINITION_OF_PROJECT } from "@/entities/entity-registry";
import { queriesOfProject } from "@/features/projects/api/project.queries";
import { Page } from "@/shared/components/layout/page";
import { ListItem } from "@/shared/components/lists/list";
import { Button } from "@/shared/components/ui/button";
import { capitalizeFirst } from "@/shared/lib/strings";

const nameOfProjectInPlural = getNameOfEntity(DEFINITION_OF_PROJECT, {
  grammaticalNumber: "plural",
});

const ListPageOfProject = ({
  onSearchChange,
  searchQuery,
}: {
  onSearchChange: (value: string) => void;
  searchQuery: string;
}) => {
  const routeRegistry = useRouteRegistry();

  return (
    <Page
      actions={
        <Button
          nativeButton={false}
          render={<Link to={routeRegistry.projects.create.to} />}
          size="sm"
        >
          <IconPlus />
          New {getNameOfEntity(DEFINITION_OF_PROJECT)}
        </Button>
      }
      subtitle="Your game design workspaces."
      title={capitalizeFirst(nameOfProjectInPlural)}
    >
      <ListOfEntities
        actionOfEmptyList={
          <Button
            nativeButton={false}
            render={<Link to={routeRegistry.projects.create.to} />}
            size="sm"
          >
            <IconPlus />
            New {getNameOfEntity(DEFINITION_OF_PROJECT)}
          </Button>
        }
        definition={DEFINITION_OF_PROJECT}
        descriptionOfEmptyList={`${capitalizeFirst(nameOfProjectInPlural)} keep your game ideas, prototypes, and experiments organized in one place.`}
        onSearchChange={onSearchChange}
        queryOptions={queriesOfProject.list()}
        renderItem={(project) => (
          <ListItem
            description={project.description}
            name={project.name}
            render={
              <Link params={{ idOfProject: project.id }} to={routeRegistry.projects.detail.to} />
            }
          />
        )}
        searchQuery={searchQuery}
      />
    </Page>
  );
};

export { ListPageOfProject };
