import {
  type ErrorComponentProps,
  createFileRoute,
  stripSearchParams,
  useNavigate,
  useSearch,
} from "@tanstack/react-router";

import { DEFINITION_OF_PROJECT } from "@/features/projects/data-access/definition-of-project";
import { queriesOfProject } from "@/features/projects/data-access/queries-of-project";
import { PageForProjectList } from "@/features/projects/pages/page-for-project-list";
import { ErrorComponentOfEntity } from "@/shared/router/error-component-of-entity";
import {
  DEFAULT_SEARCH_OF_COLLECTION,
  SCHEMA_OF_SEARCH_OF_COLLECTION,
  createHandlerForChangingCollectionSearch,
} from "@/shared/router/search-for-collection";
import { loaderForStateOfDevelopmentRoute } from "@/shared/router/state-of-development-route";

const ComponentForErrorOnRouteOfProjects = ({ error }: ErrorComponentProps) => (
  <ErrorComponentOfEntity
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
  // Search filtering is client-side, so changing searchTerm must not rerun the route loader.
  loaderDeps: () => ({}),
  loader: loaderForStateOfDevelopmentRoute("/projects"),
});
/* oxlint-enable sort-keys */

export { Route };
