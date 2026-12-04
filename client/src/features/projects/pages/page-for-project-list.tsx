import { IconPlus } from "@tabler/icons-react";
import { Link } from "@tanstack/react-router";

import type { DtoOfSummaryOfProject } from "@/shared/api/generated/projects/commands";

import { DEFINITION_OF_PROJECT } from "@/features/projects/definition-of-project";
import { TableOfProjects } from "@/features/projects/tables/table-of-projects";
import { EmptyStateForCollection } from "@/shared/components/collections/empty-state-for-collection";
import { Page } from "@/shared/components/layout/page";
import { Button } from "@/shared/components/ui/button";
import { capitalizeFirst } from "@/shared/lib/strings";
import { EMPTY } from "@/shared/lib/utils";

const DESCRIPTION_OF_EMPTY_PROJECT_LIST =
  "Projects keep your game ideas, prototypes, and experiments organized in one place.";

interface PropsOfPageForProjectList {
  onSearchChange: (value: string) => void;
  projects: DtoOfSummaryOfProject[];
  queryOfSearch: string;
}

const PageForProjectList = ({
  onSearchChange,
  projects,
  queryOfSearch,
}: PropsOfPageForProjectList) => (
  <Page
    actions={
      <Button nativeButton={false} render={<Link to="/projects/create" />} size="sm">
        <IconPlus aria-hidden="true" />
        New project
      </Button>
    }
    title={capitalizeFirst(DEFINITION_OF_PROJECT.names.plural)}
    width="full"
  >
    {projects.length === EMPTY ? (
      <EmptyStateForCollection
        description={DESCRIPTION_OF_EMPTY_PROJECT_LIST}
        nameOfEntity={DEFINITION_OF_PROJECT.names.singular}
      />
    ) : (
      <TableOfProjects
        data={projects}
        onSearchChange={onSearchChange}
        valueOfSearch={queryOfSearch}
      />
    )}
  </Page>
);
export { PageForProjectList };
export type { PropsOfPageForProjectList };
