import {
  createFileRoute,
  stripSearchParams,
  useNavigate,
  useParams,
  useRouterState,
} from "@tanstack/react-router";
import { z } from "zod";

import { useRouteRegistry } from "@/app/router/route-registry-context";
import { ErrorOfEntityList } from "@/entities/components/error-of-entity-list";
import { DEFINITION_OF_PROTOTYPE } from "@/entities/entity-registry";
import { queriesOfPrototype } from "@/features/prototypes/api/prototype.queries";
import { ListPageOfPrototype } from "@/features/prototypes/pages/list-page-of-prototype";
import { SkeletonOfEntityList } from "@/shared/components/lists/skeleton-of-entity-list";
import { QUERY_PARAMETER_OF_LIST } from "@/shared/lib/search-parameters";

const DEFAULT_SEARCH_OF_PROTOTYPE_LIST = { [QUERY_PARAMETER_OF_LIST]: "" };
const SCHEMA_OF_SEARCH_OF_PROTOTYPE_LIST = z.object({
  [QUERY_PARAMETER_OF_LIST]: z.string().default(""),
});

const PrototypeListRouteComponent = () => {
  const routeRegistry = useRouteRegistry();
  const { idOfProject } = useParams({ from: routeRegistry.projects.detail.id });
  const search = useRouterState({ select: (state) => state.location.search });
  const navigate = useNavigate();
  const searchValue: unknown = search[QUERY_PARAMETER_OF_LIST];
  const searchQuery = typeof searchValue === "string" ? searchValue : "";

  const handleSearchChange = (value: string): void => {
    navigate({
      params: { idOfProject },
      replace: true,
      search: (previous) => ({ ...previous, [QUERY_PARAMETER_OF_LIST]: value }),
      to: routeRegistry.projects.prototypes.list.to,
    }).catch(() => {
      // The current search value remains visible if navigation is interrupted.
    });
  };

  return <ListPageOfPrototype onSearchChange={handleSearchChange} searchQuery={searchQuery} />;
};

const Route = createFileRoute("/projects/$idOfProject/prototypes/")({
  component: PrototypeListRouteComponent,
  errorComponent: () => <ErrorOfEntityList definition={DEFINITION_OF_PROTOTYPE} />,
  loader: async ({ context, params }) =>
    await context.queryClient.query(queriesOfPrototype.list(params.idOfProject)),
  pendingComponent: SkeletonOfEntityList,
  search: {
    middlewares: [stripSearchParams(DEFAULT_SEARCH_OF_PROTOTYPE_LIST)],
  },
  validateSearch: SCHEMA_OF_SEARCH_OF_PROTOTYPE_LIST,
});

export { Route };
