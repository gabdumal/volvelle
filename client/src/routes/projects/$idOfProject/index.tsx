import { IconPlus } from "@tabler/icons-react";
import { useQuery, useSuspenseQuery } from "@tanstack/react-query";
import {
  Link,
  createFileRoute,
  stripSearchParams,
  useNavigate,
  useSearch,
} from "@tanstack/react-router";

import type { DtoOfProject } from "@/shared/api/generated/projects/commands";
import type { DtoOfSummaryOfPrototype } from "@/shared/api/generated/prototypes/commands";

import { DEFINITION_OF_PROJECT } from "@/features/projects/data-access/definition-of-project";
import { useDeleteMutationOfProject } from "@/features/projects/data-access/mutations-of-project";
import { queriesOfProject } from "@/features/projects/data-access/queries-of-project";
import { DEFINITION_OF_PROTOTYPE } from "@/features/prototypes/data-access/definition-of-prototype";
import { queriesOfPrototype } from "@/features/prototypes/data-access/queries-of-prototype";
import { Route as RouteOfProject } from "@/routes/projects/$idOfProject/route";
import { createAncestorsOfProject } from "@/routes/projects/-shared/ancestors-of-resource-hierarchy";
import { DataTableOfEntities } from "@/shared/components/collections/data-table-of-entities";
import { createColumnsOfEntity } from "@/shared/components/collections/data-table/columns/create-columns-of-entity";
import { SkeletonOfDataTable } from "@/shared/components/collections/data-table/views/skeleton-of-data-table";
import { EmptyStateForCollection } from "@/shared/components/collections/empty-state-for-collection";
import { MobileRowOfResource } from "@/shared/components/collections/mobile-row-of-resource";
import { DataLoadingErrorState } from "@/shared/components/feedback/states/data-loading-error-state";
import { DataRefreshWarning } from "@/shared/components/feedback/states/data-refresh-warning";
import { ContainerOfButtons } from "@/shared/components/layout/container-of-buttons";
import { Page } from "@/shared/components/layout/page";
import { Section } from "@/shared/components/layout/section";
import { ActionsForResourceDetail } from "@/shared/components/resources/actions-for-resource-detail";
import {
  type AncestorOfResource,
  BreadcrumbsOfResource,
} from "@/shared/components/resources/breadcrumbs-of-resource";
import { SectionOfResourceDetails } from "@/shared/components/resources/section-of-resource-details";
import { Button } from "@/shared/components/ui/button";
import { EMPTY } from "@/shared/lib/utils";
import { stateOfQuery } from "@/shared/query/state-of-query";
import { throwIfQueryHasError } from "@/shared/query/throw-if-query-has-error";
import { startQueryWithDevelopmentState } from "@/shared/router/loading-of-entity-with-development-state";
import {
  DEFAULT_SEARCH_OF_COLLECTION,
  SCHEMA_OF_SEARCH_OF_COLLECTION,
  createHandlerForChangingCollectionSearch,
} from "@/shared/router/search-for-collection";

interface PropsOfPageForProjectDetails {
  ancestors: readonly AncestorOfResource[];
  idOfProject: string;
  onRetryProject: () => Promise<void>;
  onSearchChange: (value: string) => void;
  project: DtoOfProject;
  queryOfSearch: string;
  refreshErrorOfProject: Error | null;
}

const columnsOfPrototype = createColumnsOfEntity<DtoOfSummaryOfPrototype>({
  getSearchableText: (prototype) => `${prototype.name} ${prototype.notes}`,
  namesOfEntity: DEFINITION_OF_PROTOTYPE.names,
  renderNameLink: (prototype) => (
    <Link
      params={{ idOfProject: prototype.idOfProject, idOfPrototype: prototype.id }}
      to="/projects/$idOfProject/prototypes/$idOfPrototype"
    />
  ),
});

const MobileRowOfPrototype = ({ record: prototype }: { record: DtoOfSummaryOfPrototype }) => (
  <MobileRowOfResource
    name={prototype.name}
    render={
      <Link
        params={{ idOfProject: prototype.idOfProject, idOfPrototype: prototype.id }}
        to="/projects/$idOfProject/prototypes/$idOfPrototype"
      />
    }
  />
);

const TableOfPrototypes = ({
  data,
  onSearchChange,
  valueOfSearch,
}: {
  data: DtoOfSummaryOfPrototype[];
  onSearchChange: (value: string) => void;
  valueOfSearch: string;
}) => (
  <DataTableOfEntities
    columns={columnsOfPrototype}
    data={data}
    getRowId={(prototype) => prototype.id}
    headingLevel="h3"
    namesOfEntity={DEFINITION_OF_PROTOTYPE.names}
    onSearchChange={onSearchChange}
    rowForMobile={MobileRowOfPrototype}
    valueOfSearch={valueOfSearch}
  />
);

const ContentOfProjectPrototypes = ({
  idOfProject,
  onSearchChange,
  queryOfSearch,
}: Pick<PropsOfPageForProjectDetails, "idOfProject" | "onSearchChange" | "queryOfSearch">) => {
  const queryOfPrototypes = useQuery(queriesOfPrototype.list(idOfProject));
  const stateOfPrototypes = stateOfQuery(queryOfPrototypes);
  const retryLoadingPrototypes = async (): Promise<void> => {
    await queryOfPrototypes.refetch({ throwOnError: true });
  };

  const contentOfPrototypes = (() => {
    switch (stateOfPrototypes.kind) {
      case "loading":
        return <SkeletonOfDataTable />;

      case "error":
        return (
          <DataLoadingErrorState
            description="The prototypes for this project could not be loaded. Check the application status and try again."
            error={stateOfPrototypes.error}
            headingLevel="h3"
            onRetry={retryLoadingPrototypes}
            title="Prototypes could not be loaded"
          />
        );

      case "data":
        return (
          <div className="flex min-w-0 flex-col gap-3">
            {typeof stateOfPrototypes.refreshError === "undefined" ? null : (
              <DataRefreshWarning
                error={stateOfPrototypes.refreshError}
                headingLevel="h3"
                onRetry={retryLoadingPrototypes}
              />
            )}
            {stateOfPrototypes.data.length === EMPTY ? (
              <EmptyStateForCollection
                description="Add a Ludii description to start exploring the rule configurations for this game."
                headingLevel="h3"
                nameOfEntity={DEFINITION_OF_PROTOTYPE.names.singular}
              />
            ) : (
              <TableOfPrototypes
                data={stateOfPrototypes.data}
                onSearchChange={onSearchChange}
                valueOfSearch={queryOfSearch}
              />
            )}
          </div>
        );

      case "idle":
        return null;

      default: {
        const unhandledState: never = stateOfPrototypes;
        throw new Error("Unsupported query state.", { cause: unhandledState });
      }
    }
  })();

  return contentOfPrototypes;
};

const PageForProjectDetails = ({
  ancestors,
  idOfProject,
  onRetryProject,
  onSearchChange,
  project,
  queryOfSearch,
  refreshErrorOfProject,
}: PropsOfPageForProjectDetails) => {
  const deleteMutation = useDeleteMutationOfProject();
  const navigate = useNavigate();
  const deleteRecord = async () => await deleteMutation.mutateAsync(project.id);
  const handleDeleteSuccess = async (): Promise<void> => {
    await navigate({ to: "/projects" });
  };

  return (
    <Page
      actions={
        <ActionsForResourceDetail
          deleteRecord={deleteRecord}
          editLink={<Link params={{ idOfProject: project.id }} to="/projects/$idOfProject/edit" />}
          isDeleting={deleteMutation.isPending}
          nameOfRecord={project.name}
          namesOfEntity={DEFINITION_OF_PROJECT.names}
          onSuccess={handleDeleteSuccess}
        />
      }
      breadcrumbs={<BreadcrumbsOfResource ancestors={ancestors} current={project.name} />}
      title={project.name}
      width="full"
    >
      {refreshErrorOfProject === null ? null : (
        <DataRefreshWarning
          description="The latest project information could not be loaded. The previously loaded project details remain available and may be out of date."
          error={refreshErrorOfProject}
          headingLevel="h2"
          onRetry={onRetryProject}
        />
      )}
      <SectionOfResourceDetails notes={project.notes} />
      <Section
        actions={
          <ContainerOfButtons>
            <Button
              nativeButton={false}
              render={
                <Link params={{ idOfProject }} to="/projects/$idOfProject/prototypes/create" />
              }
              size="sm"
            >
              <IconPlus aria-hidden="true" />
              New prototype
            </Button>
          </ContainerOfButtons>
        }
        title="Prototypes"
      >
        <ContentOfProjectPrototypes
          idOfProject={idOfProject}
          onSearchChange={onSearchChange}
          queryOfSearch={queryOfSearch}
        />
      </Section>
    </Page>
  );
};

const ComponentForRouteToDetailProject = () => {
  const { idOfProject } = RouteOfProject.useParams();
  const { searchTerm: termOfSearch } = useSearch({ from: "/projects/$idOfProject/" });
  const navigate = useNavigate({ from: "/projects/$idOfProject/" });
  const queryOfProject = useSuspenseQuery(queriesOfProject.detail(idOfProject));
  const refreshErrorOfProject = throwIfQueryHasError(
    queryOfProject,
    DEFINITION_OF_PROJECT.isNotFoundError,
  );
  const { data: project } = queryOfProject;
  const retryProject = async (): Promise<void> => {
    await queryOfProject.refetch({ throwOnError: true });
  };

  const handleSearchChange = createHandlerForChangingCollectionSearch(async (termOfSearch) => {
    await navigate({
      replace: true,
      search: (previous) => ({ ...previous, searchTerm: termOfSearch }),
    });
  });

  return (
    <PageForProjectDetails
      ancestors={createAncestorsOfProject()}
      idOfProject={idOfProject}
      onRetryProject={retryProject}
      onSearchChange={handleSearchChange}
      project={project}
      queryOfSearch={termOfSearch}
      refreshErrorOfProject={refreshErrorOfProject}
    />
  );
};

/* oxlint-disable sort-keys */
const Route = createFileRoute("/projects/$idOfProject/")({
  component: ComponentForRouteToDetailProject,
  validateSearch: SCHEMA_OF_SEARCH_OF_COLLECTION,
  search: {
    middlewares: [stripSearchParams(DEFAULT_SEARCH_OF_COLLECTION)],
  },
  // Search filtering is client-side; the prototype collection does not depend on it.
  loaderDeps: () => ({}),
  loader: async ({ abortController, context, params, preload }) => {
    await startQueryWithDevelopmentState({
      abortController,
      idOfRoute: "/projects/$idOfProject",
      optionsOfQuery: queriesOfPrototype.list(params.idOfProject),
      preload,
      queryClient: context.queryClient,
    });
    return null;
  },
});
/* oxlint-enable sort-keys */

export { Route };
