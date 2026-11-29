import { useSuspenseQuery } from "@tanstack/react-query";
import {
  type ErrorComponentProps,
  createFileRoute,
  stripSearchParams,
  useNavigate,
  useSearch,
} from "@tanstack/react-router";

import { queriesOfProject } from "@/features/projects/api/project.queries";
import { PageToDetailProject } from "@/features/projects/page-to-detail-project";
import { queriesOfPrototype } from "@/features/prototypes/api/prototype.queries";
import { DEFINITION_OF_PROTOTYPE } from "@/features/prototypes/prototype.definition";
import { Route as ProjectRoute } from "@/routes/projects/$idOfProject/route";
import { PageForErrorOnRouteOfEntity } from "@/shared/components/feedback/error/page-for-error-on-route-of-entity";
import {
  DEFAULT_SEARCH_OF_COLLECTION,
  SCHEMA_OF_SEARCH_OF_COLLECTION,
  createHandlerToChangeCollectionSearch,
} from "@/shared/router/collection-search";

const ComponentForRouteToDetailProject = () => {
  const { idOfProject } = ProjectRoute.useParams();
  const { searchTerm } = useSearch({ from: "/projects/$idOfProject/" });
  const navigate = useNavigate({ from: "/projects/$idOfProject/" });
  const { data: project } = useSuspenseQuery(queriesOfProject.detail(idOfProject));

  const handleSearchChange = createHandlerToChangeCollectionSearch(async (searchTerm) => {
    await navigate({
      replace: true,
      search: (previous) => ({ ...previous, searchTerm }),
    });
  });

  return (
    <PageToDetailProject
      onSearchChange={handleSearchChange}
      project={project}
      searchQuery={searchTerm}
    />
  );
};

const ComponentForErrorOnRouteToDetailProject = ({ error }: ErrorComponentProps) => {
  const { idOfProject } = ProjectRoute.useParams();

  return (
    <PageForErrorOnRouteOfEntity
      definitionOfEntity={DEFINITION_OF_PROTOTYPE}
      error={error}
      nameOfEntity={DEFINITION_OF_PROTOTYPE.names.plural}
      queryOptions={queriesOfPrototype.list(idOfProject)}
      routeId="/projects/$idOfProject/"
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
