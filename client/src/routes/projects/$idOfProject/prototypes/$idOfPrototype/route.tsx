import { EmptyForEntityIsNotLoaded } from "@entities/components/empty-for-entity-is-not-loaded";
import { ENTITY_KEY } from "@entities/entity-key";
import { ENTITY_REGISTRY } from "@entities/entity-registry";
import { SkeletonOfDetailOfProject } from "@features/projects/components/skeleton-of-detail-of-project";
import { isNotFoundErrorOfPrototype } from "@features/prototypes/api/prototype.api";
import { queriesOfPrototype } from "@features/prototypes/api/prototype.queries";
import { NotFoundPageOfPrototype } from "@features/prototypes/pages/not-found-page-of-prototype";
import { isPrototype } from "@features/prototypes/prototype.adapter";
import { toast } from "@shared/components/ui/toast";
import { getMessageOfError } from "@shared/lib/errors";
import { Outlet, createFileRoute, notFound, useRouter } from "@tanstack/react-router";

const PROTOTYPE_DEFINITION = ENTITY_REGISTRY[ENTITY_KEY.PROTOTYPE];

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
  const router = useRouter();

  const handleRetry = (): void => {
    router.invalidate().catch((error: unknown) => {
      toast.add({
        description: getMessageOfError(
          error,
          `Please try loading the ${PROTOTYPE_DEFINITION.names.singular} again.`,
        ),
        title: `Could not reload the ${PROTOTYPE_DEFINITION.names.singular}`,
        type: "error",
      });
    });
  };

  return <EmptyForEntityIsNotLoaded definition={PROTOTYPE_DEFINITION} onRetry={handleRetry} />;
};

const Route = createFileRoute("/projects/$idOfProject/prototypes/$idOfPrototype")({
  beforeLoad: async ({ context, params }) => {
    try {
      const prototypeData: unknown = await context.queryClient.query(
        queriesOfPrototype.detail(params.idOfProject, params.idOfPrototype),
      );

      if (!isPrototype(prototypeData)) {
        throw new Error(
          `The ${PROTOTYPE_DEFINITION.names.singular} response is incomplete or invalid.`,
        );
      }

      return { prototype: prototypeData };
    } catch (error) {
      if (isNotFoundErrorOfPrototype(error)) {
        // TanStack Router uses notFound() as a control-flow sentinel.
        // oxlint-disable-next-line typescript/only-throw-error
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
