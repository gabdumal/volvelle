import { IconPlus } from "@tabler/icons-react";
import { useSuspenseQuery } from "@tanstack/react-query";
import { Link } from "@tanstack/react-router";
import { Suspense } from "react";

import { queriesOfProject } from "@/features/projects/api/project.queries";
import { DEFINITION_OF_PROJECT } from "@/features/projects/project.definition";
import { ProjectsTable } from "@/features/projects/tables/projects-table";
import { DataTableSkeleton } from "@/shared/components/collections/data-table/views/data-table-skeleton";
import { EmptyCollection } from "@/shared/components/collections/empty-collection";
import { Page } from "@/shared/components/layout/page";
import { Button } from "@/shared/components/ui/button";
import { capitalizeFirst } from "@/shared/lib/strings";
import { EMPTY } from "@/shared/lib/utils";

const DESCRIPTION_OF_EMPTY_PROJECT_LIST =
  "Projects keep your game ideas, prototypes, and experiments organized in one place.";

interface PropsOfPageToListProjects {
  onSearchChange: (value: string) => void;
  searchQuery: string;
}

const ContentOfProjects = ({ onSearchChange, searchQuery }: PropsOfPageToListProjects) => {
  const { data: projects } = useSuspenseQuery(queriesOfProject.list());

  if (projects.length === EMPTY) {
    return (
      <EmptyCollection
        description={DESCRIPTION_OF_EMPTY_PROJECT_LIST}
        nameOfEntity={DEFINITION_OF_PROJECT.names.singular}
      />
    );
  }

  return (
    <ProjectsTable data={projects} onSearchChange={onSearchChange} searchValue={searchQuery} />
  );
};

const PageToListProjects = ({ onSearchChange, searchQuery }: PropsOfPageToListProjects) => (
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
    <Suspense fallback={<DataTableSkeleton />}>
      <ContentOfProjects onSearchChange={onSearchChange} searchQuery={searchQuery} />
    </Suspense>
  </Page>
);

export { PageToListProjects };
export type { PropsOfPageToListProjects };
