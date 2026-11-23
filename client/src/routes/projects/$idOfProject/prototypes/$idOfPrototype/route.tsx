import { Outlet, createFileRoute } from "@tanstack/react-router";

import { SkeletonOfDetailOfEntity } from "@/entities/components/skeleton-of-detail-of-entity";
import { DEFINITION_OF_PROTOTYPE } from "@/entities/entity-registry";
import { loadEntityOfRoute } from "@/entities/load-entity-of-route";
import { isNotFoundErrorOfPrototype } from "@/features/prototypes/api/prototype.api";
import { queriesOfPrototype } from "@/features/prototypes/api/prototype.queries";
import { EmptyForPrototypeIsNotLoaded } from "@/features/prototypes/components/empty-for-prototype-is-not-loaded";
import { NotFoundPageOfPrototype } from "@/features/prototypes/pages/not-found-page-of-prototype";
import { isPrototype } from "@/features/prototypes/prototype.adapter";
import { useRetryOfEntityRoute } from "@/shared/hooks/use-retry-of-entity-route";

const getBreadcrumbOfPrototype = (loaderData: unknown): string | null =>
  isPrototype(loaderData) ? loaderData.name : null;

const RouteErrorComponentOfPrototype = () => {
  const handleRetry = useRetryOfEntityRoute(DEFINITION_OF_PROTOTYPE);

  return <EmptyForPrototypeIsNotLoaded onRetry={handleRetry} />;
};

const Route = createFileRoute("/projects/$idOfProject/prototypes/$idOfPrototype")({
  component: Outlet,
  errorComponent: RouteErrorComponentOfPrototype,
  loader: async ({ context, params }) =>
    await loadEntityOfRoute({
      definition: DEFINITION_OF_PROTOTYPE,
      isEntity: isPrototype,
      isNotFoundError: isNotFoundErrorOfPrototype,
      load: async () =>
        await context.queryClient.query(
          queriesOfPrototype.detail(params.idOfProject, params.idOfPrototype),
        ),
      routeId: "/projects/$idOfProject/prototypes/$idOfPrototype",
    }),
  notFoundComponent: NotFoundPageOfPrototype,
  pendingComponent: SkeletonOfDetailOfEntity,
  staticData: { breadcrumb: getBreadcrumbOfPrototype },
});

export { Route };
