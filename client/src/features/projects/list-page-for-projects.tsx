import { IconPlus } from "@tabler/icons-react";

import type { DtoOfSummaryOfProject } from "@/shared/api/generated/projects/commands";

import { queriesOfProject } from "@/features/projects/api/project.queries";
import { NAMES_OF_PROJECT } from "@/shared/api/generated/projects/names";
import { ListItem } from "@/shared/components/lists/list";
import { ListPage } from "@/shared/components/lists/list-page";
import { Button } from "@/shared/components/ui/button";

const actionForEmptyList = (
  // The create route has not been migrated to the current frontend yet.
  <Button disabled size="sm">
    <IconPlus />
    New {NAMES_OF_PROJECT.singular}
  </Button>
);

const getSearchableTextOfProject = (project: DtoOfSummaryOfProject): string =>
  `${project.name} ${project.notes}`;

const ListPageForProject = ({
  onSearchChange,
  searchQuery,
}: {
  onSearchChange: (value: string) => void;
  searchQuery: string;
}) => (
  <ListPage
    actionForEmptyList={actionForEmptyList}
    actions={actionForEmptyList}
    getKey={(project) => project.id}
    getSearchableText={getSearchableTextOfProject}
    namesOfEntity={NAMES_OF_PROJECT}
    onSearchChange={onSearchChange}
    queryOptions={queriesOfProject.list()}
    renderItem={(project) => <ListItem description={project.notes} name={project.name} />}
    searchQuery={searchQuery}
    subtitle="Your game design workspaces."
  />
);

export { ListPageForProject };
