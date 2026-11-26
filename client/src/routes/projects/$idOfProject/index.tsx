import { useSuspenseQuery } from "@tanstack/react-query";
import {
  type ErrorComponentProps,
  createFileRoute,
  stripSearchParams,
  useNavigate,
  useSearch,
} from "@tanstack/react-router";
import { z } from "zod";

import { queriesOfProject } from "@/features/projects/api/project.queries";
import { PageToDetailProject } from "@/features/projects/page-to-detail-project";
import { queriesOfPrototype } from "@/features/prototypes/api/prototype.queries";
import { DEFINITION_OF_PROTOTYPE } from "@/features/prototypes/prototype.definition";
import { Route as ProjectRoute } from "@/routes/projects/$idOfProject/route";
import { PageForErrorOnRouteOfEntity } from "@/shared/components/feedback/error/page-for-error-on-route-of-entity";

const DEFAULT_SEARCH_OF_PROTOTYPE_LIST = { searchTerm: "" };

const SCHEMA_OF_SEARCH_OF_PROTOTYPE_LIST = z.object({
  searchTerm: z.string().default(""),
});

const ComponentForRouteToDetailProject = () => {
  const { idOfProject } = ProjectRoute.useParams();
  const { searchTerm } = useSearch({ from: "/projects/$idOfProject/" });
  const navigate = useNavigate({ from: "/projects/$idOfProject/" });
  const { data: project } = useSuspenseQuery(queriesOfProject.detail(idOfProject));

  const handleSearchChange = (value: string): void => {
    navigate({
      replace: true,
      search: (previous) => ({ ...previous, searchTerm: value }),
    }).catch(() => {
      // A later keystroke can supersede an earlier search navigation.
      // The latest committed route state remains the source of truth.
    });
  };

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
  validateSearch: SCHEMA_OF_SEARCH_OF_PROTOTYPE_LIST,
  search: {
    middlewares: [stripSearchParams(DEFAULT_SEARCH_OF_PROTOTYPE_LIST)],
  },
});
/* oxlint-enable sort-keys */

export { Route };
