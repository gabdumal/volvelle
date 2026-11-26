import {
  type ErrorComponentProps,
  createFileRoute,
  stripSearchParams,
  useNavigate,
  useSearch,
} from "@tanstack/react-router";
import { z } from "zod";

import { queriesOfProject } from "@/features/projects/api/project.queries";
import { PageToListProjects } from "@/features/projects/page-to-list-projects";
import { DEFINITION_OF_PROJECT } from "@/features/projects/project.definition";
import { PageForErrorOnRouteOfEntity } from "@/shared/components/feedback/error/page-for-error-on-route-of-entity";
import { applyDevelopmentRouteStateForNavigation } from "@/shared/router/development-route-state";
import { startQueryOfRoute } from "@/shared/router/resource-loading";

const DEFAULT_SEARCH_OF_PROJECT_LIST = { searchTerm: "" };

const SCHEMA_OF_SEARCH_OF_PROJECT_LIST = z.object({
  searchTerm: z.string().default(""),
});

const ComponentForErrorOnRouteOfProjects = ({ error }: ErrorComponentProps) => (
  <PageForErrorOnRouteOfEntity
    definitionOfEntity={DEFINITION_OF_PROJECT}
    error={error}
    nameOfEntity={DEFINITION_OF_PROJECT.names.plural}
    queryOptions={queriesOfProject.list()}
    routeId="/projects/"
  />
);

const ComponentForRouteToListProjects = () => {
  const { searchTerm } = useSearch({ from: "/projects/" });
  const navigate = useNavigate({ from: "/projects/" });

  const handleSearchChange = (value: string): void => {
    navigate({
      replace: true,
      search: (previous) => ({ ...previous, searchTerm: value }),
    }).catch(() => {
      // A later keystroke can supersede an earlier search navigation.
      // The latest committed route state remains the source of truth.
    });
  };

  return <PageToListProjects onSearchChange={handleSearchChange} searchQuery={searchTerm} />;
};

/* oxlint-disable sort-keys */
const Route = createFileRoute("/projects/")({
  component: ComponentForRouteToListProjects,
  errorComponent: ComponentForErrorOnRouteOfProjects,
  validateSearch: SCHEMA_OF_SEARCH_OF_PROJECT_LIST,
  search: {
    middlewares: [stripSearchParams(DEFAULT_SEARCH_OF_PROJECT_LIST)],
  },
  // Search filtering is client-side, so changing searchTerm must not reload the list query.
  loaderDeps: () => ({}),
  loader: async ({ abortController, context, preload }) => {
    const wasDevelopmentPendingCancelled = await applyDevelopmentRouteStateForNavigation({
      abortController,
      preload,
      routeId: "/projects",
    });

    if (wasDevelopmentPendingCancelled) {
      return null;
    }

    startQueryOfRoute({ queryClient: context.queryClient, queryOptions: queriesOfProject.list() });
    return null;
  },
});
/* oxlint-enable sort-keys */

export { Route };
