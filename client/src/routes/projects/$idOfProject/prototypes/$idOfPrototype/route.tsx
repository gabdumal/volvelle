import { Outlet, createFileRoute, notFound } from "@tanstack/react-router";

import { getNameOfEntity } from "@/entities/definition-of-entity";
import { DEFINITION_OF_PROTOTYPE } from "@/entities/entity-registry";
import { SkeletonOfDetailOfProject } from "@/features/projects/components/skeleton-of-detail-of-project";
import { isNotFoundErrorOfPrototype } from "@/features/prototypes/api/prototype.api";
import { queriesOfPrototype } from "@/features/prototypes/api/prototype.queries";
import { EmptyForPrototypeIsNotLoaded } from "@/features/prototypes/components/empty-for-prototype-is-not-loaded";
import { NotFoundPageOfPrototype } from "@/features/prototypes/pages/not-found-page-of-prototype";
import { isPrototype } from "@/features/prototypes/prototype.adapter";
import { useRetryOfEntityRoute } from "@/shared/hooks/use-retry-of-entity-route";

const getBreadcrumbOfPrototype = (context: unknown): string | null => {
  if (typeof context !== "object" || context === null || !("prototype" in context)) {
    return null;
  }

  const prototype: unknown = context.prototype;

  if (!isPrototype(prototype)) {
    return null;
  }

  return prototype.name;
};

const RouteErrorComponentOfPrototype = () => {
  const handleRetry = useRetryOfEntityRoute(DEFINITION_OF_PROTOTYPE);

  return <EmptyForPrototypeIsNotLoaded onRetry={handleRetry} />;
};

const Route = createFileRoute("/projects/$idOfProject/prototypes/$idOfPrototype")({
  beforeLoad: async ({ context, params }) => {
    try {
      const prototypeData: unknown = await context.queryClient.query(
        queriesOfPrototype.detail(params.idOfProject, params.idOfPrototype),
      );

      if (!isPrototype(prototypeData)) {
        throw new Error(
          `The ${getNameOfEntity(DEFINITION_OF_PROTOTYPE)} response is incomplete or invalid.`,
        );
      }

      return { prototype: prototypeData };
    } catch (error) {
      if (isNotFoundErrorOfPrototype(error)) {
        throw notFound({ routeId: "/projects/$idOfProject/prototypes/$idOfPrototype" });
      }
      throw error;
    }
  },
  component: Outlet,
  errorComponent: RouteErrorComponentOfPrototype,
  notFoundComponent: NotFoundPageOfPrototype,
  pendingComponent: SkeletonOfDetailOfProject,
  staticData: { breadcrumb: getBreadcrumbOfPrototype },
});

export { Route };
