import {
  type ErrorComponentProps,
  createFileRoute,
  stripSearchParams,
  useNavigate,
  useSearch,
} from "@tanstack/react-router";

import { queriesOfProject } from "@/features/projects/api/queries-of-project";
import { DEFINITION_OF_PROJECT } from "@/features/projects/definition-of-project";
import { PageForProjectList } from "@/features/projects/page-for-project-list";
import { PageForErrorOnRouteOfEntity } from "@/shared/components/feedback/error/page-for-error-on-route-of-entity";
import { startQueryOfRoute } from "@/shared/router/loading-of-resource";
import {
  DEFAULT_SEARCH_OF_COLLECTION,
  SCHEMA_OF_SEARCH_OF_COLLECTION,
  createHandlerForChangingCollectionSearch,
} from "@/shared/router/search-for-collection";
import { applyStateOfDevelopmentRouteForNavigation } from "@/shared/router/state-of-development-route";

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
  const { searchTerm: termOfSearch } = useSearch({ from: "/projects/" });
  const navigate = useNavigate({ from: "/projects/" });

  const handleSearchChange = createHandlerForChangingCollectionSearch(async (termOfSearch) => {
    await navigate({
      replace: true,
      search: (previous) => ({ ...previous, searchTerm: termOfSearch }),
    });
  });

  return <PageForProjectList onSearchChange={handleSearchChange} queryOfSearch={termOfSearch} />;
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
  loader: async ({ abortController, context, preload }) => {
    const wasDevelopmentPendingCancelled = await applyStateOfDevelopmentRouteForNavigation({
      abortController,
      preload,
      idOfRoute: "/projects",
    });

    if (wasDevelopmentPendingCancelled) {
      return null;
    }

    startQueryOfRoute({
      queryClient: context.queryClient,
      optionsOfQuery: queriesOfProject.list(),
    });
    return null;
  },
});
/* oxlint-enable sort-keys */

export { Route };
