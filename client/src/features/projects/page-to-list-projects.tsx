import { IconPlus } from "@tabler/icons-react";
import { Link } from "@tanstack/react-router";

import type { DtoOfSummaryOfProject } from "@/shared/api/generated/projects/commands";

import { queriesOfProject } from "@/features/projects/api/project.queries";
import { DEFINITION_OF_PROJECT } from "@/features/projects/project.definition";
import { ItemOnList } from "@/shared/components/lists/list";
import { PageToListEntities } from "@/shared/components/lists/page-to-list-entities";
import { Button } from "@/shared/components/ui/button";

const actionForEmptyList = (
  <Button nativeButton={false} render={<Link to="/projects/create" />} size="sm">
    <IconPlus />
    New {DEFINITION_OF_PROJECT.names.singular}
  </Button>
);

const DESCRIPTION_OF_EMPTY_PROJECT_LIST =
  "Projects keep your game ideas, prototypes, and experiments organized in one place.";

const getSearchableTextOfProject = (project: DtoOfSummaryOfProject): string =>
  `${project.name} ${project.notes}`;

interface PropsOfPageToListProjects {
  onSearchChange: (value: string) => void;
  searchQuery: string;
}

const PageToListProjects = ({ onSearchChange, searchQuery }: PropsOfPageToListProjects) => (
  <PageToListEntities
    actionForEmptyList={actionForEmptyList}
    actions={actionForEmptyList}
    descriptionOfEmptyList={DESCRIPTION_OF_EMPTY_PROJECT_LIST}
    getKey={(project) => project.id}
    getSearchableText={getSearchableTextOfProject}
    namesOfEntity={DEFINITION_OF_PROJECT.names}
    onSearchChange={onSearchChange}
    queryOptions={queriesOfProject.list()}
    renderItem={(project) => (
      <ItemOnList
        description={project.notes}
        name={project.name}
        render={<Link params={{ idOfProject: project.id }} to="/projects/$idOfProject" />}
      />
    )}
    searchQuery={searchQuery}
    subtitle="Your game design workspaces."
  />
);

export { PageToListProjects };
export type { PropsOfPageToListProjects };
