import { useSuspenseQuery } from "@tanstack/react-query";
import {
  type ErrorComponentProps,
  createFileRoute,
  stripSearchParams,
  useNavigate,
  useSearch,
} from "@tanstack/react-router";

import { queriesOfProject } from "@/features/projects/api/queries-of-project";
import { DEFINITION_OF_PROJECT } from "@/features/projects/definition-of-project";
import { PageForProjectList } from "@/features/projects/pages/page-for-project-list";
import { PageForErrorOnRouteOfEntity } from "@/shared/components/feedback/error/page-for-error-on-route-of-entity";
import { startQueryWithDevelopmentState } from "@/shared/router/loading-of-entity-with-development-state";
import {
  DEFAULT_SEARCH_OF_COLLECTION,
  SCHEMA_OF_SEARCH_OF_COLLECTION,
  createHandlerForChangingCollectionSearch,
} from "@/shared/router/search-for-collection";

const ComponentForErrorOnRouteOfProjects = ({ error }: ErrorComponentProps) => (
  <PageForErrorOnRouteOfEntity
    definitionOfEntity={DEFINITION_OF_PROJECT}
    error={error}
    idOfRoute="/projects/"
    nameOfEntity={DEFINITION_OF_PROJECT.names.plural}
    optionsOfQuery={queriesOfProject.list()}
  />
);

const ComponentForRouteToListProjects = () => {
  const { data: projects } = useSuspenseQuery(queriesOfProject.list());
  const { searchTerm: termOfSearch } = useSearch({ from: "/projects/" });
  const navigate = useNavigate({ from: "/projects/" });

  const handleSearchChange = createHandlerForChangingCollectionSearch(async (termOfSearch) => {
    await navigate({
      replace: true,
      search: (previous) => ({ ...previous, searchTerm: termOfSearch }),
    });
  });

  return (
    <PageForProjectList
      onSearchChange={handleSearchChange}
      projects={projects}
      queryOfSearch={termOfSearch}
    />
  );
};

/* oxlint-disable sort-keys */
const Route = createFileRoute("/projects/")({
  component: ComponentForRouteToListProjects,
  errorComponent: ComponentForErrorOnRouteOfProjects,
  validateSearch: SCHEMA_OF_SEARCH_OF_COLLECTION,
  search: {
    middlewares: [stripSearchParams(DEFAULT_SEARCH_OF_COLLECTION)],
  },
  // Search filtering is client-side, so changing searchTerm must not reload the list query.
  loaderDeps: () => ({}),
  loader: async ({ abortController, context, preload }) =>
    await startQueryWithDevelopmentState({
      abortController,
      idOfRoute: "/projects",
      optionsOfQuery: queriesOfProject.list(),
      preload,
      queryClient: context.queryClient,
    }),
});
/* oxlint-enable sort-keys */

export { Route };
