import { IconPlus } from "@tabler/icons-react";
import { useQuery } from "@tanstack/react-query";
import { Link } from "@tanstack/react-router";

import { DEFINITION_OF_PROJECT } from "@/features/projects/data-access/definition-of-project";
import { queriesOfProject } from "@/features/projects/data-access/queries-of-project";
import { TableOfProjects } from "@/features/projects/tables/table-of-projects";
import { EmptyStateForCollection } from "@/shared/components/collections/empty-state-for-collection";
import { ErrorAlert } from "@/shared/components/feedback/error-alert";
import { DataLoadingErrorState } from "@/shared/components/feedback/states/data-loading-error-state";
import { Page } from "@/shared/components/layout/page";
import { Button } from "@/shared/components/ui/button";
import { capitalizeFirst } from "@/shared/lib/strings";
import { EMPTY } from "@/shared/lib/utils";
import { stateOfQuery } from "@/shared/query/state-of-query";

const DESCRIPTION_OF_EMPTY_PROJECT_LIST =
  "Projects keep your game ideas, prototypes, and experiments organized in one place.";

interface PropsOfPageForProjectList {
  onSearchChange: (value: string) => void;
  queryOfSearch: string;
}

const PageForProjectList = ({ onSearchChange, queryOfSearch }: PropsOfPageForProjectList) => {
  const queryOfProjects = useQuery(queriesOfProject.list());
  const stateOfProjects = stateOfQuery(queryOfProjects);

  const retryLoadingProjects = async (): Promise<void> => {
    await queryOfProjects.refetch({ throwOnError: true });
  };

  return (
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
      {stateOfProjects.kind === "loading" ? (
        <TableOfProjects
          data={[]}
          isLoading
          onSearchChange={onSearchChange}
          valueOfSearch={queryOfSearch}
        />
      ) : null}
      {stateOfProjects.kind === "error" ? (
        <DataLoadingErrorState
          description="It was not possible to load your projects. Check the application status and try again."
          error={stateOfProjects.error}
          onRetry={retryLoadingProjects}
          title="Projects could not be loaded"
        />
      ) : null}
      {stateOfProjects.kind === "data" ? (
        <>
          {stateOfProjects.error === null ? null : (
            <ErrorAlert
              description="Projects could not be refreshed. Previously loaded information is still shown."
              error={stateOfProjects.error}
              title="Projects refresh failed"
            />
          )}
          {stateOfProjects.data.length === EMPTY ? (
            <EmptyStateForCollection
              description={DESCRIPTION_OF_EMPTY_PROJECT_LIST}
              nameOfEntity={DEFINITION_OF_PROJECT.names.singular}
            />
          ) : (
            <TableOfProjects
              data={stateOfProjects.data}
              onSearchChange={onSearchChange}
              valueOfSearch={queryOfSearch}
            />
          )}
        </>
      ) : null}
    </Page>
  );
};
export { PageForProjectList };
export type { PropsOfPageForProjectList };
