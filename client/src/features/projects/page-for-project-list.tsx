import { IconPlus } from "@tabler/icons-react";
import { useSuspenseQuery } from "@tanstack/react-query";
import { Link } from "@tanstack/react-router";
import { Suspense } from "react";

import { queriesOfProject } from "@/features/projects/api/queries-of-project";
import { DEFINITION_OF_PROJECT } from "@/features/projects/definition-of-project";
import { TableOfProjects } from "@/features/projects/tables/table-of-projects";
import { SkeletonOfDataTable } from "@/shared/components/collections/data-table/views/skeleton-of-data-table";
import { EmptyStateForCollection } from "@/shared/components/collections/empty-state-for-collection";
import { Page } from "@/shared/components/layout/page";
import { Button } from "@/shared/components/ui/button";
import { capitalizeFirst } from "@/shared/lib/strings";
import { EMPTY } from "@/shared/lib/utils";

const DESCRIPTION_OF_EMPTY_PROJECT_LIST =
  "Projects keep your game ideas, prototypes, and experiments organized in one place.";

interface PropsOfPageForProjectList {
  onSearchChange: (value: string) => void;
  queryOfSearch: string;
}

const ContentOfProjects = ({ onSearchChange, queryOfSearch }: PropsOfPageForProjectList) => {
  const { data: projects } = useSuspenseQuery(queriesOfProject.list());

  if (projects.length === EMPTY) {
    return (
      <EmptyStateForCollection
        description={DESCRIPTION_OF_EMPTY_PROJECT_LIST}
        nameOfEntity={DEFINITION_OF_PROJECT.names.singular}
      />
    );
  }

  return (
    <TableOfProjects
      data={projects}
      onSearchChange={onSearchChange}
      valueOfSearch={queryOfSearch}
    />
  );
};

const PageForProjectList = ({ onSearchChange, queryOfSearch }: PropsOfPageForProjectList) => (
  <Page
    actions={
      <Button nativeButton={false} render={<Link to="/projects/create" />} size="sm">
        <IconPlus aria-hidden="true" />
        New project
      </Button>
    }
    subtitle="Your game design workspaces."
    title={capitalizeFirst(DEFINITION_OF_PROJECT.names.plural)}
    width="full"
  >
    <Suspense fallback={<SkeletonOfDataTable />}>
      <ContentOfProjects onSearchChange={onSearchChange} queryOfSearch={queryOfSearch} />
    </Suspense>
  </Page>
);

export { PageForProjectList };
export type { PropsOfPageForProjectList };
