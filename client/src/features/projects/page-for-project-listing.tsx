import { IconPlus } from "@tabler/icons-react";
import { Link } from "@tanstack/react-router";

import type { DtoOfSummaryOfProject } from "@/shared/api/generated/projects/commands";

import { queriesOfProject } from "@/features/projects/api/project.queries";
import { NAMES_OF_PROJECT } from "@/shared/api/generated/projects/names";
import { ListItem } from "@/shared/components/lists/list";
import { ListPage } from "@/shared/components/lists/list-page";
import { Button } from "@/shared/components/ui/button";

const actionForEmptyList = (
  <Button nativeButton={false} render={<Link to="/projects/create" />} size="sm">
    <IconPlus />
    New {NAMES_OF_PROJECT.singular}
  </Button>
);

const DESCRIPTION_OF_EMPTY_PROJECT_LIST =
  "Projects keep your game ideas, prototypes, and experiments organized in one place.";

const getSearchableTextOfProject = (project: DtoOfSummaryOfProject): string =>
  `${project.name} ${project.notes}`;

const PageForProjectListing = ({
  onSearchChange,
  searchQuery,
}: {
  onSearchChange: (value: string) => void;
  searchQuery: string;
}) => (
  <ListPage
    actionForEmptyList={actionForEmptyList}
    actions={actionForEmptyList}
    descriptionOfEmptyList={DESCRIPTION_OF_EMPTY_PROJECT_LIST}
    getKey={(project) => project.id}
    getSearchableText={getSearchableTextOfProject}
    namesOfEntity={NAMES_OF_PROJECT}
    onSearchChange={onSearchChange}
    queryOptions={queriesOfProject.list()}
    renderItem={(project) => (
      <ListItem
        description={project.notes}
        name={project.name}
        render={<Link params={{ idOfProject: project.id }} to="/projects/$idOfProject" />}
      />
    )}
    searchQuery={searchQuery}
    subtitle="Your game design workspaces."
  />
);

export { PageForProjectListing };
