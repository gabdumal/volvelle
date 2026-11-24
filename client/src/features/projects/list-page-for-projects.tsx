import { IconPlus } from "@tabler/icons-react";

import type { DtoOfSummaryOfProject } from "@/shared/api/generated/projects/commands";
import type { ListPagePreviewState } from "@/shared/components/lists/list-page-state";

import { queriesOfProject } from "@/features/projects/api/project.queries";
import { NAMES_OF_PROJECT } from "@/shared/api/generated/projects/names";
import { ListItem } from "@/shared/components/lists/list";
import { ListPage } from "@/shared/components/lists/list-page";
import { Button } from "@/shared/components/ui/button";
import { capitalizeFirst } from "@/shared/lib/strings";

const getSearchableTextOfProject = (project: DtoOfSummaryOfProject): string =>
  `${project.name} ${project.notes}`;

const ListPageForProject = ({
  onSearchChange,
  previewState,
  searchQuery,
}: {
  onSearchChange: (value: string) => void;
  previewState?: ListPagePreviewState;
  searchQuery: string;
}) => (
  <ListPage
    actions={
      // The create route has not been migrated to the current frontend yet.
      <Button disabled size="sm">
        <IconPlus />
        New {NAMES_OF_PROJECT.singular}
      </Button>
    }
    getKey={(project) => project.id}
    getSearchableText={getSearchableTextOfProject}
    onSearchChange={onSearchChange}
    previewState={previewState}
    queryOptions={queriesOfProject.list()}
    renderItem={(project) => <ListItem description={project.notes} name={project.name} />}
    searchLabel={`Search ${NAMES_OF_PROJECT.plural}`}
    searchQuery={searchQuery}
    subtitle="Your game design workspaces."
    title={capitalizeFirst(NAMES_OF_PROJECT.plural)}
  />
);

export { ListPageForProject };
