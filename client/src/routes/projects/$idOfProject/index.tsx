import { useSuspenseQuery } from "@tanstack/react-query";
import {
  type ErrorComponentProps,
  createFileRoute,
  stripSearchParams,
  useNavigate,
  useSearch,
} from "@tanstack/react-router";

import { queriesOfProject } from "@/features/projects/api/queries-of-project";
import { PageForProjectDetails } from "@/features/projects/page-for-project-details";
import { queriesOfPrototype } from "@/features/prototypes/api/queries-of-prototype";
import { DEFINITION_OF_PROTOTYPE } from "@/features/prototypes/definition-of-prototype";
import { Route as RouteOfProject } from "@/routes/projects/$idOfProject/route";
import { PageForErrorOnRouteOfEntity } from "@/shared/components/feedback/error/page-for-error-on-route-of-entity";
import {
  DEFAULT_SEARCH_OF_COLLECTION,
  SCHEMA_OF_SEARCH_OF_COLLECTION,
  createHandlerForChangingCollectionSearch,
} from "@/shared/router/search-for-collection";

const ComponentForRouteToDetailProject = () => {
  const { idOfProject } = RouteOfProject.useParams();
  const { searchTerm: termOfSearch } = useSearch({ from: "/projects/$idOfProject/" });
  const navigate = useNavigate({ from: "/projects/$idOfProject/" });
  const { data: project } = useSuspenseQuery(queriesOfProject.detail(idOfProject));

  const handleSearchChange = createHandlerForChangingCollectionSearch(async (termOfSearch) => {
    await navigate({
      replace: true,
      search: (previous) => ({ ...previous, searchTerm: termOfSearch }),
    });
  });

  return (
    <PageForProjectDetails
      onSearchChange={handleSearchChange}
      project={project}
      queryOfSearch={termOfSearch}
    />
  );
};

const ComponentForErrorOnRouteToDetailProject = ({ error }: ErrorComponentProps) => {
  const { idOfProject } = RouteOfProject.useParams();

  return (
    <PageForErrorOnRouteOfEntity
      definitionOfEntity={DEFINITION_OF_PROTOTYPE}
      error={error}
      idOfRoute="/projects/$idOfProject/"
      nameOfEntity={DEFINITION_OF_PROTOTYPE.names.plural}
      optionsOfQuery={queriesOfPrototype.list(idOfProject)}
    />
  );
};

/* oxlint-disable sort-keys */
const Route = createFileRoute("/projects/$idOfProject/")({
  component: ComponentForRouteToDetailProject,
  errorComponent: ComponentForErrorOnRouteToDetailProject,
  validateSearch: SCHEMA_OF_SEARCH_OF_COLLECTION,
  search: {
    middlewares: [stripSearchParams(DEFAULT_SEARCH_OF_COLLECTION)],
  },
});
/* oxlint-enable sort-keys */

export { Route };
