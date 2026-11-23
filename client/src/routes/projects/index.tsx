import {
  createFileRoute,
  stripSearchParams,
  useNavigate,
  useRouterState,
} from "@tanstack/react-router";
import { z } from "zod";

import { useRouteRegistry } from "@/app/router/route-registry-context";
import { ErrorOfEntityList } from "@/entities/components/error-of-entity-list";
import { DEFINITION_OF_PROJECT } from "@/entities/entity-registry";
import { queriesOfProject } from "@/features/projects/api/project.queries";
import { ListPageOfProject } from "@/features/projects/pages/list-page-of-project";
import { SkeletonOfEntityList } from "@/shared/components/lists/skeleton-of-entity-list";
import { QUERY_PARAMETER_OF_LIST } from "@/shared/lib/search-parameters";

const DEFAULT_SEARCH_OF_PROJECT_LIST = { [QUERY_PARAMETER_OF_LIST]: "" };
const SCHEMA_OF_SEARCH_OF_PROJECT_LIST = z.object({
  [QUERY_PARAMETER_OF_LIST]: z.string().default(""),
});

const ProjectListRouteComponent = () => {
  const routeRegistry = useRouteRegistry();
  const search = useRouterState({ select: (state) => state.location.search });
  const navigate = useNavigate();
  const searchValue: unknown = search[QUERY_PARAMETER_OF_LIST];
  const searchQuery = typeof searchValue === "string" ? searchValue : "";

  const handleSearchChange = (value: string): void => {
    navigate({
      replace: true,
      search: (previous) => ({ ...previous, [QUERY_PARAMETER_OF_LIST]: value }),
      to: routeRegistry.projects.list.to,
    }).catch(() => {
      // The current search value remains visible if navigation is interrupted.
    });
  };

  return <ListPageOfProject onSearchChange={handleSearchChange} searchQuery={searchQuery} />;
};

const Route = createFileRoute("/projects/")({
  component: ProjectListRouteComponent,
  errorComponent: () => <ErrorOfEntityList definition={DEFINITION_OF_PROJECT} />,
  loader:  async ({ context }) => context.queryClient.query(queriesOfProject.list()),
  pendingComponent: SkeletonOfEntityList,
  search: {
    middlewares: [stripSearchParams(DEFAULT_SEARCH_OF_PROJECT_LIST)],
  },
  validateSearch: SCHEMA_OF_SEARCH_OF_PROJECT_LIST,
});

export { Route };
