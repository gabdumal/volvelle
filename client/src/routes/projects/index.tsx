import { IconPlus } from "@tabler/icons-react";
import { useQuery } from "@tanstack/react-query";
import {
  type ErrorComponentProps,
  Link,
  createFileRoute,
  stripSearchParams,
  useNavigate,
  useSearch,
} from "@tanstack/react-router";

import type { ProjectInListOfProjects } from "@/shared/api/generated/projects/commands";

import { DEFINITION_OF_PROJECT } from "@/features/projects/data-access/definition-of-project";
import { queriesOfProject } from "@/features/projects/data-access/queries-of-project";
import { DataTableOfEntities } from "@/shared/components/collections/data-table-of-entities";
import { createColumnsOfEntity } from "@/shared/components/collections/data-table/columns/create-columns-of-entity";
import { MobileRowOfResource } from "@/shared/components/collections/mobile-row-of-resource";
import { DataRefreshWarning } from "@/shared/components/feedback/states/data-refresh-warning";
import { StateOfDataLoadingError } from "@/shared/components/feedback/states/state-of-data-loading-error";
import { Page } from "@/shared/components/layout/page";
import { Button } from "@/shared/components/ui/button";
import { capitalizeFirst } from "@/shared/lib/strings";
import { stateOfQuery } from "@/shared/query/state-of-query";
import { startQueryWithDevelopmentState } from "@/shared/router/loading-of-entity-with-development-state";
import { PageForEntityLoadError } from "@/shared/router/page-for-entity-load-error";
import {
  DEFAULT_SEARCH_OF_COLLECTION,
  SCHEMA_OF_SEARCH_OF_COLLECTION,
  createHandlerForChangingCollectionSearch,
} from "@/shared/router/search-for-collection";

const DESCRIPTION_OF_EMPTY_PROJECT_LIST =
  "Projects keep your game ideas, prototypes, and experiments organized in one place.";

interface PropsOfPageToListProjects {
  onSearchChange: (value: string) => void;
  queryOfSearch: string;
}

const columnsOfProjects = createColumnsOfEntity<ProjectInListOfProjects>({
  getSearchableText: (project) => `${project.name} ${project.notes}`,
  namesOfEntity: DEFINITION_OF_PROJECT.names,
  renderNameLink: (project) => (
    <Link params={{ idOfProject: project.id }} to="/projects/$idOfProject" />
  ),
});

const MobileRowOfProject = ({ record: project }: { record: ProjectInListOfProjects }) => (
  <MobileRowOfResource
    name={project.name}
    render={<Link params={{ idOfProject: project.id }} to="/projects/$idOfProject" />}
  />
);

const TableOfProjects = ({
  data,
  isLoading,
  onSearchChange,
  valueOfSearch,
}: {
  data: ProjectInListOfProjects[];
  isLoading?: boolean;
  onSearchChange: (value: string) => void;
  valueOfSearch: string;
}) => (
  <DataTableOfEntities
    columns={columnsOfProjects}
    data={data}
    descriptionOfEmptyCollection={DESCRIPTION_OF_EMPTY_PROJECT_LIST}
    getRowId={(project) => project.id}
    isLoading={isLoading}
    namesOfEntity={DEFINITION_OF_PROJECT.names}
    onSearchChange={onSearchChange}
    rowForMobile={MobileRowOfProject}
    valueOfSearch={valueOfSearch}
  />
);

const PageToListProjects = ({ onSearchChange, queryOfSearch }: PropsOfPageToListProjects) => {
  const queryOfProjects = useQuery(queriesOfProject.list());
  const stateOfProjects = stateOfQuery(queryOfProjects);

  const retryLoadingProjects = async (): Promise<void> => {
    await queryOfProjects.refetch({ throwOnError: true });
  };

  const contentOfProjects = (() => {
    switch (stateOfProjects.kind) {
      case "loading":
        return (
          <TableOfProjects
            data={[]}
            isLoading
            onSearchChange={onSearchChange}
            valueOfSearch={queryOfSearch}
          />
        );

      case "error":
        return (
          <StateOfDataLoadingError
            description="It was not possible to load your projects. Check the application status and try again."
            error={stateOfProjects.error}
            onRetry={retryLoadingProjects}
            title="Projects could not be loaded"
          />
        );

      case "data":
        return (
          <div className="flex min-w-0 flex-col gap-3">
            {typeof stateOfProjects.refreshError === "undefined" ? null : (
              <DataRefreshWarning
                error={stateOfProjects.refreshError}
                headingLevel="h2"
                onRetry={retryLoadingProjects}
              />
            )}

            <TableOfProjects
              data={stateOfProjects.data}
              onSearchChange={onSearchChange}
              valueOfSearch={queryOfSearch}
            />
          </div>
        );

      case "idle":
        return null;

      default: {
        const unhandledState: never = stateOfProjects;
        throw new Error("Unsupported query state.", { cause: unhandledState });
      }
    }
  })();

  return (
    <Page
      actions={
        <Button nativeButton={false} render={<Link to="/projects/create" />} size="sm">
          <IconPlus aria-hidden="true" />
          Create project
        </Button>
      }
      title={capitalizeFirst(DEFINITION_OF_PROJECT.names.plural)}
      width="full"
    >
      {contentOfProjects}
    </Page>
  );
};

const ViewToListProjects = () => {
  const { searchTerm: termOfSearch } = useSearch({ from: "/projects/" });
  const navigate = useNavigate({ from: "/projects/" });

  const handleSearchChange = createHandlerForChangingCollectionSearch(async (termOfSearch) => {
    await navigate({
      replace: true,
      search: (previous) => ({ ...previous, searchTerm: termOfSearch }),
    });
  });

  return <PageToListProjects onSearchChange={handleSearchChange} queryOfSearch={termOfSearch} />;
};

const ErrorStateForRouteToListProjects = ({ error }: ErrorComponentProps) => (
  <PageForEntityLoadError
    definitionOfEntity={DEFINITION_OF_PROJECT}
    error={error}
    idOfRoute="/projects/"
    nameOfEntity={DEFINITION_OF_PROJECT.names.plural}
    optionsOfQuery={queriesOfProject.list()}
    returnToParent={{ nameOfParent: "overview", renderLinkToParent: <Link to="/" /> }}
  />
);

// Keep TanStack Router options in this order; their declaration order affects TypeScript inference.
/* oxlint-disable sort-keys */
const Route = createFileRoute("/projects/")({
  component: ViewToListProjects,
  errorComponent: ErrorStateForRouteToListProjects,
  validateSearch: SCHEMA_OF_SEARCH_OF_COLLECTION,
  search: {
    middlewares: [stripSearchParams(DEFAULT_SEARCH_OF_COLLECTION)],
  },
  // Search filtering is client-side, so changing searchTerm must not restart the query.
  loaderDeps: () => ({}),
  loader: async ({ abortController, context, preload }) => {
    await startQueryWithDevelopmentState({
      abortController,
      idOfRoute: "/projects",
      optionsOfQuery: queriesOfProject.list(),
      preload,
      queryClient: context.queryClient,
    });
    return null;
  },
});
/* oxlint-enable sort-keys */

export { Route };
